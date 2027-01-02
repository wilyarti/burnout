(() => {
  'use strict';

  /* =========================================================================
     SYNTHESIZED WEB AUDIO (Zero external files)
     ========================================================================= */
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (muted) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  let lastCoinSfxAt = 0;
  function proximityGain(worldPos) {
    if (!worldPos || typeof player === 'undefined' || !player || !player.pos) return 1.0;
    const dx = worldPos.x - player.pos.x;
    const dz = worldPos.z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d <= 8) return 1.0;
    if (d >= 28) return 0.0;
    const t = 1 - (d - 8) / 20;
    return t * t;
  }

  function playTone(freq, dur, type = 'sine', vol = 0.11, slideTo = null, worldPos = null) {
    const atten = proximityGain(worldPos);
    if (atten <= 0.025) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    if (!Number.isFinite(freq) || freq <= 0) return;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo && Number.isFinite(slideTo) && slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(Math.max(0.002, vol * atten), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function sfxPickup(n = 1, worldPos = null) { const b = 360 + Math.min(Number(n) || 0, 18) * 30; playTone(b, 0.08, 'triangle', 0.1, b * 1.24, worldPos); }
  function sfxDrop(worldPos = null) { playTone(300, 0.075, 'sine', 0.09, 210, worldPos); }
  function sfxCoin(c = 1, worldPos = null) {
    const nowMs = performance.now();
    if (nowMs - lastCoinSfxAt < 110) return;
    if (proximityGain(worldPos) <= 0.025) return;
    lastCoinSfxAt = nowMs;
    const f = 820 + Math.min(c, 8) * 70;
    playTone(f, 0.07, 'sine', 0.075, f * 1.38, worldPos);
  }
  function sfxScrap(worldPos = null) { playTone(165, 0.14, 'sawtooth', 0.07, 115, worldPos); }
  function sfxLaunch(worldPos = null) { playTone(210, 0.16, 'triangle', 0.11, 680, worldPos); }
  function sfxMuxClick(worldPos = null) { playTone(660, 0.06, 'square', 0.08, 920, worldPos); }
  function sfxGateOk(worldPos = null) {
    playTone(523.25, 0.085, 'triangle', 0.11, null, worldPos);
    setTimeout(() => playTone(659.25, 0.1, 'triangle', 0.11, null, worldPos), 50);
    setTimeout(() => playTone(783.99, 0.13, 'triangle', 0.12, null, worldPos), 100);
  }
  function sfxGateZero(worldPos = null) { playTone(220, 0.1, 'sawtooth', 0.055, 175, worldPos); }
  function sfxUnlock(worldPos = null) {
    if (proximityGain(worldPos) <= 0.025) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => playTone(f, 0.18, 'triangle', 0.13, null, worldPos), i * 60));
  }
  function sfxContractDone(worldPos = null) {
    if (proximityGain(worldPos) <= 0.025) return;
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => setTimeout(() => playTone(f, 0.18, 'triangle', 0.13, null, worldPos), i * 55));
  }
  function sfxBridgeOpen(worldPos = null) {
    if (proximityGain(worldPos) <= 0.025) return;
    [392, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((f, i) => setTimeout(() => playTone(f, 0.22, 'triangle', 0.14, null, worldPos), i * 65));
  }
  function sfxMechBoard() {
    playTone(110, 0.22, 'sawtooth', 0.12, 65);
    setTimeout(() => playTone(180, 0.18, 'square', 0.09, 420), 140);
    setTimeout(() => playTone(440, 0.28, 'triangle', 0.13, 880), 270);
  }
  function sfxMechEject() {
    playTone(520, 0.16, 'triangle', 0.11, 220);
    setTimeout(() => playTone(160, 0.16, 'sawtooth', 0.08, 95), 90);
  }
  function sfxSimdBlast(worldPos = null) {
    if (proximityGain(worldPos) <= 0.025) return;
    [261.6, 329.6, 392.0, 523.25, 659.25, 1046.5].forEach((f, i) => setTimeout(() => playTone(f, 0.22, 'triangle', 0.13, null, worldPos), i * 38));
  }
  function sfxFoghorn(worldPos = null) {
    if (proximityGain(worldPos) <= 0.025) return;
    playTone(74, 0.95, 'sawtooth', 0.14, 68, worldPos);
    setTimeout(() => playTone(110, 0.85, 'triangle', 0.11, 102, worldPos), 40);
  }

  /* =========================================================================
     BUBBLES-INSPIRED STRIPED PALETTE + FULL COLOUR-CODED BLOCK TIERS
     Palette mirrors web/bubbles.js OKLab bit colours (bits 0..7)
     ========================================================================= */
  const BUB_COLS = [
    '#F9AEA2', // bit 0 (1)   - coral pink
    '#8BDFFA', // bit 1 (2)   - sky blue
    '#E5D367', // bit 2 (4)   - warm gold
    '#B7F0AB', // bit 3 (8)   - mint green
    '#A1B5F2', // bit 4 (16)  - periwinkle
    '#D3B460', // bit 5 (32)  - amber ochre
    '#99F2E0', // bit 6 (64)  - seafoam cyan
    '#E4A0BF', // bit 7 (128) - orchid rose
  ];

  const BIT_DEF = {
    '0':     { label: '0',    sub: 'BLUE',    color: 0x38bdf8, hex: '#38bdf8', stripes: ['#38bdf8', '#8BDFFA', '#38bdf8'], text: '#082f49', value: 4,    emissive: 0x0369a1, glow: 0.0,  num: 0,    scale: 1.0,  weight: 1 },
    '1':     { label: '1',    sub: 'GREEN',   color: 0x22c55e, hex: '#22c55e', stripes: ['#22c55e', '#B7F0AB', '#22c55e'], text: '#052e16', value: 5,    emissive: 0x15803d, glow: 0.0,  num: 1,    scale: 1.0,  weight: 1 },
    'not1':  { label: '1',    sub: 'MINT',    color: 0x10b981, hex: '#10b981', stripes: ['#10b981', '#99F2E0', '#B7F0AB'], text: '#022c22', value: 22,   emissive: 0x059669, glow: 0.35, num: 1,    scale: 1.02, weight: 1 },
    'not0':  { label: '0',    sub: 'TEAL',    color: 0x2dd4bf, hex: '#2dd4bf', stripes: ['#2dd4bf', '#8BDFFA', '#99F2E0'], text: '#042f2e', value: 24,   emissive: 0x0f766e, glow: 0.35, num: 0,    scale: 1.02, weight: 1 },
    'and1':  { label: '1',    sub: 'YELLOW',  color: 0xfacc15, hex: '#facc15', stripes: ['#facc15', '#E5D367', '#fde047'], text: '#422006', value: 52,   emissive: 0xca8a04, glow: 0.55, num: 1,    scale: 1.05, weight: 1 },
    'and0':  { label: '0',    sub: 'SCRAP',   color: 0x64748b, hex: '#64748b', stripes: ['#64748b', '#94a3b8'],            text: '#0f172a', value: 2,    emissive: 0x334155, glow: 0.0,  num: 0,    scale: 1.0,  weight: 1 },
    'xor1':  { label: '1',    sub: 'VIOLET',  color: 0xc084fc, hex: '#c084fc', stripes: ['#c084fc', '#E4A0BF', '#A1B5F2'], text: '#2e1065', value: 78,   emissive: 0x7e22ce, glow: 0.6,  num: 1,    scale: 1.06, weight: 1 },
    'xor0':  { label: '0',    sub: 'SCRAP',   color: 0x64748b, hex: '#64748b', stripes: ['#64748b', '#94a3b8'],            text: '#0f172a', value: 2,    emissive: 0x334155, glow: 0.0,  num: 0,    scale: 1.0,  weight: 1 },
    'num2':  { label: '2',    sub: 'ORANGE',  color: 0xf97316, hex: '#f97316', stripes: ['#F9AEA2', '#f97316', '#E5D367'], text: '#431407', value: 85,   emissive: 0xc2410c, glow: 0.45, num: 2,    scale: 1.12, weight: 1 },
    'num4':  { label: '4',    sub: 'PINK',    color: 0xec4899, hex: '#ec4899', stripes: ['#E4A0BF', '#ec4899', '#F9AEA2'], text: '#500724', value: 155,  emissive: 0xbe185d, glow: 0.65, num: 4,    scale: 1.18, weight: 1 },
    'num8':  { label: '8',    sub: 'PURPLE',  color: 0x8b5cf6, hex: '#8b5cf6', stripes: ['#A1B5F2', '#8b5cf6', '#E4A0BF'], text: '#1e1b4b', value: 290,  emissive: 0x6d28d9, glow: 0.8,  num: 8,    scale: 1.26, weight: 2 },
    'num16': { label: '16',   sub: 'CYAN',    color: 0x06b6d4, hex: '#06b6d4', stripes: ['#8BDFFA', '#06b6d4', '#99F2E0'], text: '#083344', value: 520,  emissive: 0x0e7490, glow: 0.9,  num: 16,   scale: 1.32, weight: 2 },
    'num32': { label: '32',   sub: 'LIME',    color: 0x84cc16, hex: '#84cc16', stripes: ['#B7F0AB', '#84cc16', '#E5D367'], text: '#1a2e05', value: 650,  emissive: 0x4d7c0f, glow: 0.95, num: 32,   scale: 1.40, weight: 2 },
    'num64': { label: '64',   sub: 'RED',     color: 0xef4444, hex: '#ef4444', stripes: ['#F9AEA2', '#ef4444', '#D3B460'], text: '#450a0a', value: 980,  emissive: 0xb91c1c, glow: 1.05, num: 64,   scale: 1.48, weight: 3 },
    'mux0':  { label: '128',  sub: 'SKY',     color: 0x38bdf8, hex: '#38bdf8', stripes: ['#8BDFFA', '#A1B5F2', '#99F2E0'], text: '#082f49', value: 1150, emissive: 0x0284c7, glow: 1.05, num: 128,  scale: 1.56, weight: 3 },
    'mux1':  { label: '128',  sub: 'ROSE',    color: 0xf472b6, hex: '#f472b6', stripes: ['#E4A0BF', '#F9AEA2', '#E5D367'], text: '#500724', value: 1450, emissive: 0xdb2777, glow: 1.05, num: 128,  scale: 1.56, weight: 3 },
    'byte':  { label: '255',  sub: 'BYTE',    color: 0xfde047, hex: '#fde047', stripes: BUB_COLS,                          text: '#0f172a', value: 2100, emissive: 0xeab308, glow: 1.25, num: 255,  scale: 1.66, weight: 3 },
    'kb':    { label: '1024', sub: 'KILO',    color: 0x22d3ee, hex: '#22d3ee', stripes: ['#8BDFFA', '#E5D367', '#99F2E0', '#A1B5F2'], text: '#082f49', value: 4200, emissive: 0x06b6d4, glow: 1.35, num: 1024, scale: 1.80, weight: 4 },
    'vec4':      { label: '4096', sub: 'SIMD',  color: 0xf43f5e, hex: '#f43f5e', stripes: ['#F9AEA2', '#E5D367', '#99F2E0', '#E4A0BF'], text: '#4c0519', value: 6200,  emissive: 0xe11d48, glow: 1.5,  num: 4096,  scale: 2.05, weight: 6, mechOnly: true },
    'container':           { label: '32K',  sub: '40FT',   color: 0xf59e0b, hex: '#f59e0b', stripes: ['#f59e0b', '#fbbf24', '#38bdf8', '#f97316'], text: '#0f172a', value: 18500, emissive: 0xd97706, glow: 1.65, num: 32768, scale: 1.0,  weight: 12, isContainer: true, titanOnly: true },
    'crop_carrots':        { label: '🥕',   sub: 'CARROT', color: 0xf97316, hex: '#f97316', stripes: ['#f97316', '#22c55e', '#fb923c'],            text: '#0f172a', value: 1400,  emissive: 0xea580c, glow: 0.75, num: 1,     scale: 1.0,  weight: 1 },
    'crop_potatoes':       { label: '🥔',   sub: 'SPUD',   color: 0xd97706, hex: '#d97706', stripes: ['#d97706', '#eab308', '#84cc16'],            text: '#0f172a', value: 2200,  emissive: 0xb45309, glow: 0.75, num: 2,     scale: 1.0,  weight: 1 },
    'crop_wheat':          { label: '🌾',   sub: 'WHEAT',  color: 0xfacc15, hex: '#facc15', stripes: ['#facc15', '#f59e0b', '#fde047'],            text: '#0f172a', value: 3400,  emissive: 0xca8a04, glow: 0.80, num: 3,     scale: 1.0,  weight: 1 },
    'crop_sweet_potatoes': { label: '🍠',   sub: 'YAM',    color: 0xc2410c, hex: '#c2410c', stripes: ['#c2410c', '#f97316', '#16a34a'],            text: '#0f172a', value: 5200,  emissive: 0x9a3412, glow: 0.80, num: 4,     scale: 1.0,  weight: 1 },
    'crop_taro':           { label: '🌿',   sub: 'TARO',   color: 0x14b8a6, hex: '#14b8a6', stripes: ['#14b8a6', '#22c55e', '#2dd4bf'],            text: '#0f172a', value: 7800,  emissive: 0x0d9488, glow: 0.85, num: 5,     scale: 1.0,  weight: 1 },
    'crop_corn':           { label: '🌽',   sub: 'CORN',   color: 0xfde047, hex: '#fde047', stripes: ['#fde047', '#84cc16', '#facc15'],            text: '#0f172a', value: 11500, emissive: 0xeab308, glow: 0.85, num: 6,     scale: 1.0,  weight: 1 },
    'crop_maize':          { label: '🌾',   sub: 'MAIZE',  color: 0xea580c, hex: '#ea580c', stripes: ['#ea580c', '#facc15', '#d97706'],            text: '#0f172a', value: 16500, emissive: 0xc2410c, glow: 0.90, num: 7,     scale: 1.0,  weight: 1 },
    'crop_beans':          { label: '🫘',   sub: 'BEANS',  color: 0x10b981, hex: '#10b981', stripes: ['#10b981', '#34d399', '#059669'],            text: '#0f172a', value: 24000, emissive: 0x059669, glow: 0.95, num: 8,     scale: 1.0,  weight: 1 },
  };

  function hexStr(n) { return '#' + n.toString(16).padStart(6, '0'); }
  function stripesGradientCSS(kind) {
    const d = BIT_DEF[kind] || BIT_DEF['1'];
    const cols = d.stripes;
    if (!cols || cols.length <= 1) return d.hex;
    const w = 100 / cols.length;
    return 'linear-gradient(90deg,' + cols.map((c, i) => `${c} ${(i * w).toFixed(1)}% ${((i + 1) * w).toFixed(1)}%`).join(',') + ')';
  }

  function bitVal(kind) { return BIT_DEF[kind].num & 1; }
  function isShiftable(kind) {
    return kind === 'num2' || kind === 'num4' || kind === 'num8' || kind === 'num16' || kind === 'num32';
  }
  function isMuxInput(kind) {
    return kind === 'num4' || kind === 'num8' || kind === 'num16' || kind === 'num32' || kind === 'num64';
  }
  function isSimdInput(kind) {
    return BIT_DEF[kind].num >= 64;
  }

  /* =========================================================================
     8 PROGRESSIVELY LARGER ISLANDS (2x4 SERPENTINE ARCHIPELAGO)
     1: Manual -> 2: Manual+Conveyor -> 3: Minions+Conveyor ->
     4: Minions+Conveyor+Forklift -> 5: Drones+Forklift ->
     6: Gantry Crane+Drones -> 7: Full Fleet -> 8: Large MK-IV Mech Suit
     ========================================================================= */
  const ISLANDS = [
    {
      id: 0, badge: 'LVL 1', name: 'BIT SHED', tierTag: 'Manual',
      cx: 0, cz: 0, w: 22, d: 20, mult: 1.0,
      floorHex: '#25354c', gridHex: 'rgba(148, 163, 184, 0.16)', rimHex: 0x38bdf8,
      desc: '1 · Manual: Carry color-coded 0s (Blue) & 1s (Green) through NOT, AND (Yellow), and XOR (Violet).',
      unlocked: true, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['0', '1'], qty: 6, pay: 5,  title: 'STARTER: Ship 0s or 1s',   hint: 'Ship 6 raw bits to fund NOT Gate ($25)', short: '0 or 1' },
        { accept: ['not1'],   qty: 3, pay: 24, title: 'NOT GATE: Make Mint 1',   hint: 'Load Blue 0 into NOT Gate → Mint 1', short: 'Mint 1' },
        { accept: ['not0'],   qty: 2, pay: 28, title: 'NOT GATE: Make Teal 0',   hint: 'Load Green 1 into NOT Gate → Teal 0', short: 'Teal 0' },
        { accept: ['and1'],   qty: 3, pay: 58, title: 'AND PRESS: Make Yellow 1', hint: 'Load two Green 1s into AND Press → Yellow 1', short: 'Yellow 1' },
        { accept: ['xor1'],   qty: 3, pay: 85, title: 'XOR FORGE: Make Violet 1', hint: 'Load Green 1 + Blue 0 into XOR Forge → Violet 1', short: 'Violet 1' },
      ],
      postAccept: ['not1', 'not0', 'and1', 'xor1'],
    },
    {
      id: 1, badge: 'LVL 2', name: 'CONVEYOR MILL', tierTag: 'Manual + Conveyor',
      cx: 30, cz: 0, w: 26, d: 22, mult: 1.25,
      floorHex: '#352740', gridHex: 'rgba(251, 146, 60, 0.16)', rimHex: 0xf97316,
      desc: '2 · Manual + Conveyor: Unlock animated Conveyor Belts feeding Binary Adder (1+1=2) & Barrel Shifter (2→4).',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['num2'], qty: 4, pay: 90,  title: 'BINARY ADD: Make 2 (10₂)',   hint: 'Feed Green 1 + 1 → Adder → Orange 2!', short: '2 (10₂)' },
        { accept: ['num4'], qty: 4, pay: 165, title: 'LEFT SHIFT: Make 4 (2<<1)',  hint: 'Conveyor feeds Orange 2 → Shifter → Pink 4!', short: '4 (100₂)' },
      ],
      postAccept: ['num2', 'num4', 'num8'],
    },
    {
      id: 2, badge: 'LVL 3', name: 'LABOURER YARD', tierTag: 'Minions + Conveyor',
      cx: 64, cz: 0, w: 30, d: 26, mult: 1.55,
      floorHex: '#1b353b', gridHex: 'rgba(45, 212, 191, 0.17)', rimHex: 0x2dd4bf,
      desc: '3 · Minions + Conveyor: Hire hard-hat Labourer Minions + Conveyor + Arc Catapult to double 4→8→16.',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['num8'],  qty: 4, pay: 290, title: 'SHIFT ×2: Make 8 (4<<1)',   hint: 'Feed Pink 4 → Shifter → Glowing Purple 8!', short: '8 (1000₂)' },
        { accept: ['num16'], qty: 4, pay: 490, title: 'POWER 2⁴: Make 16 (8<<1)',  hint: 'Catapult flings Purple 8 → Shifter → Cyan 16!', short: '16 (2⁴)' },
      ],
      postAccept: ['num8', 'num16', 'num32'],
    },
    {
      id: 3, badge: 'LVL 4', name: 'FORKLIFT DEPOT', tierTag: 'Minions + Conveyor + Forklift',
      cx: 102, cz: 0, w: 34, d: 28, mult: 1.9,
      floorHex: '#2c2b46', gridHex: 'rgba(250, 204, 21, 0.16)', rimHex: 0xfacc15,
      desc: '4 · Minions + Conveyor + Forklift: Deploy an Autonomous Pallet Forklift + 2:1 Multiplexer & Loop Feeder.',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['mux0'], qty: 3, pay: 920,  title: 'MUX LANE 0: Make Sky 128', hint: 'Keep SEL=0 & load 16 into Lane 0 → Sky 128', short: 'Sky 128' },
        { accept: ['mux1'], qty: 3, pay: 1180, title: 'MUX LANE 1: Make Rose 128', hint: 'Step on green SEL pad, load 16 into Lane 1 → Rose 128', short: 'Rose 128' },
      ],
      postAccept: ['mux0', 'mux1', 'num32', 'byte'],
    },
    {
      id: 4, badge: 'LVL 5', name: 'DRONE BAY', tierTag: 'Forklift + Cargo Drones',
      cx: 102, cz: -36, w: 36, d: 32, mult: 2.3,
      floorHex: '#182f46', gridHex: 'rgba(56, 189, 248, 0.18)', rimHex: 0x06b6d4,
      desc: '5 · Hover Cargo Drones + Forklift: Quad-rotor drones zip 16→32→64 into a 0xFF Rainbow Byte Packer!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['num32'], qty: 4, pay: 740,  title: 'TURBO SHIFT: Make 32 (2⁵)', hint: 'Shift Cyan 16 → Glowing Lime 32!', short: '32 (2⁵)' },
        { accept: ['num64'], qty: 3, pay: 1150, title: 'BYTE PREP: Make 64 (2⁶)',   hint: 'Shift Lime 32 → Crimson 64!', short: '64 (2⁶)' },
        { accept: ['byte'],  qty: 3, pay: 2200, title: 'FULL BYTE: Pack 255 (0xFF)', hint: 'Feed Crimson 64 into MUX → Rainbow 255 Byte!', short: '255 (0xFF)' },
      ],
      postAccept: ['num32', 'num64', 'byte'],
    },
    {
      id: 5, badge: 'LVL 6', name: 'GANTRY CACHE', tierTag: 'Drones + Mag-Rail Crane',
      cx: 60, cz: -36, w: 36, d: 32, mult: 2.75,
      floorHex: '#2f1f3a', gridHex: 'rgba(236, 72, 153, 0.17)', rimHex: 0xec4899,
      desc: '6 · Overhead Mag-Rail Gantry Crane + Drones: Magnetic rail crane sweeps 64s & Bytes into 1KB Server Forge.',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['byte'], qty: 3, pay: 2400, title: 'CACHE FILL: Ship 255 Bytes', hint: 'Gantry Crane feeds 64s → MUX → Rainbow 255!', short: '255 (0xFF)' },
        { accept: ['kb'],   qty: 3, pay: 4400, title: 'KILOBYTE: Forge 1KB (1024)', hint: 'Combine two 64/Byte blocks → Glowing 1KB!', short: '1KB (1024)' },
      ],
      postAccept: ['byte', 'kb'],
    },
    {
      id: 6, badge: 'LVL 7', name: 'VECTOR CLUSTER', tierTag: 'Full Automation Fleet',
      cx: 17, cz: -36, w: 38, d: 34, mult: 3.3,
      floorHex: '#19352b', gridHex: 'rgba(52, 211, 153, 0.18)', rimHex: 0x10b981,
      desc: '7 · Full Fleet (Conveyors + Minions + Forklift + Drones): High-throughput Byte & 1KB parallel line!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['byte'], qty: 4, pay: 2800, title: 'CLUSTER FEED: Ship 4× 255',  hint: 'Full fleet packs 64s into Rainbow 255 Bytes!', short: '255 (0xFF)' },
        { accept: ['kb'],   qty: 4, pay: 5200, title: 'SERVER RACK: Ship 4× 1KB',   hint: 'Forge 4× 1KB (1024) to unlock Field 8 Bridge!', short: '1KB (1024)' },
      ],
      postAccept: ['byte', 'kb', 'mux0', 'mux1'],
    },
    {
      id: 7, badge: 'LVL 8', name: 'SIMD MECH FOUNDRY', tierTag: 'Large MK-IV Mech Suit',
      cx: -28, cz: -36, w: 40, d: 44, mult: 4.0,
      floorHex: '#2d1d46', gridHex: 'rgba(250, 204, 21, 0.2)', rimHex: 0xfacc15,
      desc: '8 · Large Mech Suit & Laydown Yard: Pilot the MK-IV Exo-Suit and fill all 11 Laydown Yard bays from 0 → 1024!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['num32', 'num64'], qty: 6, pay: 1100, title: 'MECH BAY: Fund MK-IV Suit', hint: 'Ship 32/64 blocks to build the MK-IV Mech Suit!', short: '32 or 64' },
        { accept: ['vec4'],           qty: 4, pay: 7200, title: 'SIMD ×4: Fire 4 Lanes!',    hint: 'Climb into MK-IV Mech & slam 4 blocks → Prismatic VEC4!', short: 'VEC4 (SIMD)' },
        { accept: ['kb'],             qty: 3, pay: 5600, title: 'FINAL CORE: Ship 1KB',      hint: 'Forge 1KB (1024) alongside VEC4 to master Field 8!', short: '1KB (1024)' },
      ],
      postAccept: ['vec4', 'kb', 'byte'],
    },
    {
      id: 8, badge: 'LVL 9', name: 'TITAN CONTAINER TERMINAL', tierTag: 'Super Mega Titan & 40ft Sea Containers',
      cx: -86, cz: -36, w: 60, d: 52, mult: 5.0, disabled: true,
      floorHex: '#182436', gridHex: 'rgba(250, 204, 21, 0.2)', rimHex: 0xf59e0b,
      desc: '9 · Super Mega Titan Terminal: Pilot the colossal Titan Mech & Container Reach-Stacker (too massive to leave!) to forge & crane-load 16 giant 10× rectangular sea containers!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['container'], qty: 16, pay: 24000, title: 'MEGA SHIP: Load 16 Giant Containers', hint: 'Forge 10× rectangular containers & drop at the Ship-to-Shore Crane!', short: '40FT Container' },
      ],
      postAccept: ['container', 'vec4', 'kb'],
    },
    {
      id: 9, badge: 'SORT YARD', name: 'BITWISE SORTING YARD', tierTag: 'Integrated into Machine Assembly',
      cx: 0, cz: 52, w: 72, d: 64, mult: 6.0, disabled: true,
      floorHex: '#132a2e', gridHex: 'rgba(45, 212, 191, 0.22)', rimHex: 0x2dd4bf,
      desc: 'Integrated directly into per-level machine assembly & upgrades.',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['kb'], qty: 10, pay: 25000, title: 'SORTING YARD: Sort All 10 Rings + Bin Zeros', hint: 'Use >> / << / AND / NOT diverters to route 1024→1 into Rings & 0 into the Zero Bin!', short: '10 Rings + Zero Bin' },
      ],
      postAccept: ['0', '1', 'num2', 'num4', 'num8', 'num16', 'num32', 'num64', 'mux0', 'byte', 'kb'],
    },
    {
      id: 10, badge: 'LVL 10', name: 'MEMORY WAREHOUSE', tierTag: 'Removed Standalone Yard',
      cx: 0, cz: 132, w: 120, d: 68, mult: 8.0, disabled: true,
      floorHex: '#152033', gridHex: 'rgba(56, 189, 248, 0.22)', rimHex: 0x38bdf8,
      desc: 'Removed standalone stacking yard.',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['kb'], qty: 16, pay: 42000, title: 'MEMORY RACK: Load/Unload 16 Pallets', hint: 'Board the Electric Forklift, pick up at Receiving Dock, lift mast (Q/Z) & match 0x address!', short: '16 Address Jobs' },
      ],
      postAccept: ['kb', 'byte', 'vec4'],
    },
    // =========================================================================
    // AGRARIAN PREHISTORIC ERA (LEVELS 9-16) — Tropical Jungle & Golden Savanna
    // 8 Fast-Cycle Crops, Thatched Huts, Prehistoric Machines & Class Beasts!
    // =========================================================================
    {
      id: 11, badge: 'LVL 9', name: 'CARROT THATCH VILLAGE', tierTag: 'Agrarian · Carrots (Tropical Jungle)',
      cx: -75, cz: -36, y: 0, w: 38, d: 34, mult: 5.2, isAgrarian: true, cropId: 'carrots', biome: 'jungle',
      floorHex: '#1c3d28', gridHex: 'rgba(74, 222, 128, 0.16)', rimHex: 0x22c55e,
      desc: '9 · Tropical Jungle Clearing · Grow snappy 4.5s Carrots, upgrade thatched huts, and train your Plow/Beast!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['crop_carrots'], qty: 10, pay: 14000, title: 'HARVEST: 10× Carrots', hint: 'Walk over glowing ripe Carrot beds (or upgrade Plow for auto-harvest)!', short: '🥕 Carrots' },
      ],
      postAccept: ['crop_carrots'],
    },
    {
      id: 12, badge: 'LVL 10', name: 'SPUD SAVANNA CAMP', tierTag: 'Agrarian · Potatoes (Golden Savanna)',
      cx: -121, cz: -36, y: 0, w: 38, d: 34, mult: 6.4, isAgrarian: true, cropId: 'potatoes', biome: 'savanna',
      floorHex: '#3b3319', gridHex: 'rgba(250, 204, 21, 0.16)', rimHex: 0xeab308,
      desc: '10 · Sun-Baked Savanna Camp · Dig golden Potatoes in 5.0s cycles and expand your Animal Husbandry!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['crop_potatoes'], qty: 14, pay: 22000, title: 'HARVEST: 14× Potatoes', hint: 'Harvest ripe Savanna Potato mounds to unlock Sun-Wheat Steppe!', short: '🥔 Potatoes' },
      ],
      postAccept: ['crop_potatoes'],
    },
    {
      id: 13, badge: 'LVL 11', name: 'SUN-WHEAT STEPPE', tierTag: 'Agrarian · Wheat (Amber Savanna)',
      cx: -167, cz: -36, y: 0, w: 38, d: 34, mult: 7.8, isAgrarian: true, cropId: 'wheat', biome: 'savanna',
      floorHex: '#423117', gridHex: 'rgba(245, 158, 11, 0.17)', rimHex: 0xf59e0b,
      desc: '11 · Prehistoric Amber Steppe · Reap golden Wheat fields (5.5s cycles) with Oxen, Draft Horses & huts!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['crop_wheat'], qty: 18, pay: 34000, title: 'HARVEST: 18× Wheat', hint: 'Reap glowing Wheat plots and upgrade your class Plow/Beast!', short: '🌾 Wheat' },
      ],
      postAccept: ['crop_wheat'],
    },
    {
      id: 14, badge: 'LVL 12', name: 'YAM JUNGLE TERRACE', tierTag: 'Agrarian · Sweet Potatoes (Subtropical)',
      cx: -213, cz: -36, y: 0, w: 38, d: 34, mult: 9.5, isAgrarian: true, cropId: 'sweet_potatoes', biome: 'jungle',
      floorHex: '#3a231c', gridHex: 'rgba(249, 115, 22, 0.17)', rimHex: 0xf97316,
      desc: '12 · Red-Earth Subtropical Terrace · Pull Sweet Potatoes (6.0s cycles) under giant prehistoric palms!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['crop_sweet_potatoes'], qty: 22, pay: 52000, title: 'HARVEST: 22× Sweet Potatoes', hint: 'Harvest Sweet Potato ridges & push north to Taro Lagoon!', short: '🍠 Sweet Potatoes' },
      ],
      postAccept: ['crop_sweet_potatoes'],
    },
    {
      id: 15, badge: 'LVL 13', name: 'TARO LAGOON MARSH', tierTag: 'Agrarian · Taro (Tropical Marsh)',
      cx: -213, cz: -78, y: 0, w: 38, d: 34, mult: 11.5, isAgrarian: true, cropId: 'taro', biome: 'jungle',
      floorHex: '#153b35', gridHex: 'rgba(20, 184, 166, 0.18)', rimHex: 0x14b8a6,
      desc: '13 · Misty Tropical Taro Marsh · Unleash Steam Tractors, Triceratops, or Cave Trolls on lush Taro beds!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['crop_taro'], qty: 26, pay: 78000, title: 'HARVEST: 26× Taro', hint: 'Harvest broad-leaf Taro patches & upgrade Animal Husbandry!', short: '🌿 Taro' },
      ],
      postAccept: ['crop_taro'],
    },
    {
      id: 16, badge: 'LVL 14', name: 'GOLDEN CORN CANOPY', tierTag: 'Agrarian · Corn (Rainforest)',
      cx: -167, cz: -78, y: 0, w: 38, d: 34, mult: 14.0, isAgrarian: true, cropId: 'corn', biome: 'jungle',
      floorHex: '#263b1a', gridHex: 'rgba(132, 204, 22, 0.18)', rimHex: 0x84cc16,
      desc: '14 · Sunlit Rainforest Corn Canopy · Diesel Tractors, T-Rexes & Mountain Trolls tear through tall Corn!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['crop_corn'], qty: 30, pay: 115000, title: 'HARVEST: 30× Corn', hint: 'Reap towering Golden Corn stalks & upgrade your village hut!', short: '🌽 Corn' },
      ],
      postAccept: ['crop_corn'],
    },
    {
      id: 17, badge: 'LVL 15', name: 'ANCIENT MAIZE MESA', tierTag: 'Agrarian · Maize (Prehistoric Savanna)',
      cx: -121, cz: -78, y: 0, w: 38, d: 34, mult: 17.5, isAgrarian: true, cropId: 'maize', biome: 'savanna',
      floorHex: '#3f2a1d', gridHex: 'rgba(217, 119, 6, 0.18)', rimHex: 0xd97706,
      desc: '15 · Prehistoric Savanna Mesa · Cultivate rainbow Ancient Maize with apex beasts & prehistoric harvesters!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['crop_maize'], qty: 36, pay: 165000, title: 'HARVEST: 36× Maize', hint: 'Harvest Ancient Maize rows to unlock the final Primeval Bean Grove!', short: '🌾 Maize' },
      ],
      postAccept: ['crop_maize'],
    },
    {
      id: 18, badge: 'LVL 16', name: 'PRIMEVAL BEAN GROVE', tierTag: 'Agrarian Apex · Beans (Emerald Canopy)',
      cx: -75, cz: -78, y: 0, w: 38, d: 34, mult: 22.0, isAgrarian: true, cropId: 'beans', biome: 'jungle',
      floorHex: '#193824', gridHex: 'rgba(16, 185, 129, 0.20)', rimHex: 0x10b981,
      desc: '16 · Apex Primeval Canopy · Combine Harvesters, Brontosauruses & Rock Giants crown your Agrarian Empire!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['crop_beans'], qty: 42, pay: 240000, title: 'APEX HARVEST: 42× Beans', hint: 'Harvest Primeval Bean trellises to master all 16 levels!', short: '🫘 Beans' },
      ],
      postAccept: ['crop_beans'],
    },
  ];

  function levelProgressionNumber(islandId) {
    if (islandId >= 11) return islandId - 2; // 11->9, 12->10, ..., 18->16
    return Math.max(1, (islandId || 0) + 1);
  }
  function levelN2Scale(islandId) {
    const n = levelProgressionNumber(islandId);
    if (n <= 1) return 1;
    // Steep n^2 difficulty curve across all 64 levels
    return Math.round(n * n * 0.75 * 10) / 10;
  }
  // Tag all 64 active levels into 8 Contiguous Memory Sectors (8 parts each)
  const ACTIVE_LEVEL_IDS = [];
  ISLANDS.forEach((isl) => { if (!isl.disabled) ACTIVE_LEVEL_IDS.push(isl.id); });
  ACTIVE_LEVEL_IDS.forEach((id, idx) => {
    const isl = ISLANDS[id];
    isl.sectorId = Math.min(7, Math.floor(idx / 8));
    isl.partIdx = idx % 8;
    isl.memAddrHex = '0x' + idx.toString(16).toUpperCase().padStart(2, '0');
  });

  // Keep hand-tuned contract quantities on ground & early sky levels (no runaway 18x multiplier)

  function getActiveContract(islandId) {
    const isl = ISLANDS[islandId];
    if (isl.mastered || isl.contractIdx >= isl.contracts.length) return null;
    return isl.contracts[isl.contractIdx];
  }

  const LOGIC_RULES = [
    { id: 'NOT_0',    gate: 'LOGIC GATES',  expr: '!0 = 1 (Inverter)' },
    { id: 'NOT_1',    gate: 'LOGIC GATES',  expr: '!1 = 0 (Inverter)' },
    { id: 'AND_00',   gate: 'LOGIC GATES',  expr: '0 & 0 = 0' },
    { id: 'AND_01',   gate: 'LOGIC GATES',  expr: '0 & 1 = 0' },
    { id: 'AND_11',   gate: 'LOGIC GATES',  expr: '1 & 1 = 1 (Both 1!)' },
    { id: 'XOR_01',   gate: 'LOGIC GATES',  expr: '0 ^ 1 = 1 (Different!)' },
    { id: 'XOR_11',   gate: 'LOGIC GATES',  expr: '1 ^ 1 = 0 (Same = 0)' },
    { id: 'ADD_11',   gate: 'BINARY MATH',  expr: '1 + 1 = 2 (10₂)' },
    { id: 'SHL_2',    gate: 'BINARY MATH',  expr: '2 << 1 = 4 (×2)' },
    { id: 'SHL_4',    gate: 'BINARY MATH',  expr: '4 << 1 = 8 (×2)' },
    { id: 'SHL_8',    gate: 'BINARY MATH',  expr: '8 << 1 = 16 (2⁴)' },
    { id: 'SHL_16',   gate: 'BINARY MATH',  expr: '16 << 1 = 32 (2⁵)' },
    { id: 'LOOP_SHL', gate: 'CPU HARDWARE', expr: 'ARC LOOP: Feedback << 1' },
    { id: 'MUX_SEL0', gate: 'CPU HARDWARE', expr: '2:1 MUX: SEL=0 routes D0' },
    { id: 'MUX_SEL1', gate: 'CPU HARDWARE', expr: '2:1 MUX: SEL=1 routes D1' },
    { id: 'BYTE_FF',  gate: 'CPU HARDWARE', expr: 'BYTE = 255 (0xFF)' },
    { id: 'KB_1024',  gate: 'CPU HARDWARE', expr: 'KILOBYTE = 1024 (2¹⁰)' },
    { id: 'SIMD_4X',  gate: 'CPU HARDWARE', expr: 'SIMD: 4 lanes in 1 cycle!' },
  ];

  /* =========================================================================
     THREE.JS SCENE & ISOMETRIC CAMERA
     ========================================================================= */
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x0f1a2b);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0f1a2b, 145, 390);

  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 240);
  const camOffset = new THREE.Vector3(18, 20.5, 18);
  camera.position.copy(camOffset);
  camera.lookAt(0, 0, 0);

  let currentZoom = 1.0;
  function applyCameraFrustum() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / Math.max(h, 1);
    const baseFrustum = w < 600 ? 22.5 : 19.5;
    const frustumSize = baseFrustum * currentZoom;
    camera.left = (-frustumSize * aspect) / 2;
    camera.right = (frustumSize * aspect) / 2;
    camera.top = frustumSize / 2;
    camera.bottom = -frustumSize / 2;
    camera.updateProjectionMatrix();
  }
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    applyCameraFrustum();
  }
  window.addEventListener('resize', resize);
  resize();

  scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x1e293b, 0.92));
  const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.98);
  dirLight.position.set(22, 38, 18);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  const sd = 36;
  dirLight.shadow.camera.left = -sd;
  dirLight.shadow.camera.right = sd;
  dirLight.shadow.camera.top = sd;
  dirLight.shadow.camera.bottom = -sd;
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 120;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);
  scene.add(dirLight.target);

  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1140, 620),
    new THREE.MeshStandardMaterial({ color: 0x0b1628, roughness: 0.45, metalness: 0.25 })
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(42, -1.65, -16);
  scene.add(waterMesh);

  /* =========================================================================
     PROCEDURAL BUBBLES-STRIPED BLOCK TEXTURES + BLOOM HALO SPRITES
     ========================================================================= */
  const glowSpriteTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.52)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  })();

  const glowHalos = [];
  const bitTextureCache = {};

  function getBitMaterials(kind) {
    if (bitTextureCache[kind]) return bitTextureCache[kind];
    const def = BIT_DEF[kind];
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');

    // Bubbles-inspired crisp vertical stripes!
    const stripes = def.stripes && def.stripes.length > 0 ? def.stripes : [def.hex];
    const sw = 128 / stripes.length;
    for (let i = 0; i < stripes.length; i++) {
      g.fillStyle = stripes[i];
      g.fillRect(Math.floor(i * sw), 0, Math.ceil(sw) + 1, 128);
    }
    // Subtle glossy diagonal sheen
    const sheen = g.createLinearGradient(0, 0, 128, 128);
    sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.fillStyle = sheen;
    g.fillRect(0, 0, 128, 128);

    // Crisp outer frame
    g.strokeStyle = def.glow >= 0.8 ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.68)';
    g.lineWidth = def.glow >= 0.8 ? 10 : 8;
    g.strokeRect(6, 6, 116, 116);

    // High-contrast badge pill behind label so numbers are ultra-legible over stripes
    g.fillStyle = 'rgba(15, 23, 42, 0.42)';
    g.beginPath();
    g.roundRect(18, 22, 92, 84, 16);
    g.fill();

    g.fillStyle = '#ffffff';
    const fontSize = def.label.length >= 4 ? 32 : def.label.length === 3 ? 40 : def.label.length === 2 ? 48 : 58;
    g.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(def.label, 64, 54);
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.font = '800 18px ui-monospace, monospace';
    g.fillText(def.sub, 64, 92);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const isGlow = def.glow >= 0.6;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: isGlow ? 0.16 : 0.3,
      metalness: isGlow ? 0.42 : 0.12,
      emissive: new THREE.Color(def.emissive),
      emissiveIntensity: 0.16 + def.glow * 0.42,
    });
    bitTextureCache[kind] = mat;
    return mat;
  }

  function makeFloorTexture(bgHex, gridStroke, repX, repZ) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = bgHex;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = gridStroke;
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 253, 253);
    g.fillStyle = 'rgba(255,255,255,0.025)';
    g.fillRect(10, 10, 236, 236);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX, repZ);
    return tex;
  }

  function makeBeltTexture(accentHex) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#1e293b';
    g.fillRect(0, 0, 128, 128);
    // Subtle dark rubber grooves
    g.fillStyle = '#0f172a';
    for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 8);
    // Glowing directional chevrons
    g.strokeStyle = accentHex;
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let cy = 32; cy <= 96; cy += 64) {
      g.beginPath();
      g.moveTo(26, cy + 16);
      g.lineTo(64, cy - 14);
      g.lineTo(102, cy + 16);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  const bitGeo = new THREE.BoxGeometry(0.66, 0.46, 0.66);
  const vecGeo = new THREE.BoxGeometry(0.92, 0.62, 0.92);
  const containerGeo = new THREE.BoxGeometry(3.8, 1.55, 1.65);
  const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.22, metalness: 0.55 });

  function createBitMesh(kind) {
    const def = BIT_DEF[kind];
    if (def.isContainer) {
      const m = new THREE.Mesh(containerGeo, getBitMaterials(kind));
      m.castShadow = true;
      m.receiveShadow = true;
      // Corrugated steel ribs & yellow corner castings so it looks like a real 40-ft sea container!
      const ribMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.65 });
      const castMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.5 });
      for (let rx = -1.45; rx <= 1.46; rx += 0.58) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.42, 1.72), ribMat);
        rib.position.x = rx;
        m.add(rib);
      }
      [[-1.88, 0.74, 0.8], [1.88, 0.74, 0.8], [-1.88, 0.74, -0.8], [1.88, 0.74, -0.8],
       [-1.88, -0.74, 0.8], [1.88, -0.74, 0.8], [-1.88, -0.74, -0.8], [1.88, -0.74, -0.8]].forEach(([cx, cy, cz]) => {
        const corner = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), castMat);
        corner.position.set(cx, cy, cz);
        m.add(corner);
      });
      const sprMat = new THREE.SpriteMaterial({
        map: glowSpriteTex, color: def.color, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const spr = new THREE.Sprite(sprMat);
      spr.scale.set(5.4, 3.2, 1);
      m.add(spr);
      glowHalos.push({ sprite: spr, baseScale: 5.4, isWide: true, phase: Math.random() * Math.PI * 2 });
      return m;
    }
    const sc = def.scale || 1.0;
    const m = new THREE.Mesh(bitGeo, getBitMaterials(kind));
    m.scale.set(sc, sc, sc);
    m.castShadow = true;
    m.receiveShadow = true;
    // Higher-value blocks get an additive bloom halo sprite!
    if (def.glow >= 0.45) {
      const sprMat = new THREE.SpriteMaterial({
        map: glowSpriteTex,
        color: def.color,
        transparent: true,
        opacity: Math.min(0.85, 0.28 + def.glow * 0.34),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const spr = new THREE.Sprite(sprMat);
      const baseScale = 1.35 + def.glow * 0.48;
      spr.scale.set(baseScale, baseScale, 1);
      spr.position.y = 0.04;
      m.add(spr);
      glowHalos.push({ sprite: spr, baseScale, phase: Math.random() * Math.PI * 2 });
    }
    return m;
  }

  /* =========================================================================
     BUILD ALL 8 ISLANDS + 7 BUILDABLE BRIDGES
     ========================================================================= */
  const walkRects = [];
  function addWalkRect(minX, maxX, minZ, maxZ, y0 = 0, y1 = 0, axis = '') {
    walkRects.push({ minX, maxX, minZ, maxZ, y0, y1, axis });
  }
  function isPointWalkable(x, z) {
    for (const r of walkRects) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return true;
    }
    return false;
  }
  function getGroundHeight(x, z) {
    let bestY = null;
    for (const r of walkRects) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        let y = r.y0 || 0;
        if (r.axis === 'x' && r.maxX > r.minX) {
          const t = Math.max(0, Math.min(1, (x - r.minX) / (r.maxX - r.minX)));
          y = r.y0 + (r.y1 - r.y0) * t;
        } else if (r.axis === 'z' && r.maxZ > r.minZ) {
          const t = Math.max(0, Math.min(1, (z - r.minZ) / (r.maxZ - r.minZ)));
          y = r.y0 + (r.y1 - r.y0) * t;
        }
        if (bestY === null || y > bestY) bestY = y;
      }
    }
    return bestY !== null ? bestY : 0;
  }

  // Smooth circle-vs-circle bump/slide obstacle avoidance around machines, spawners, and dock piers
  function resolveObstacles(pos, actorRadius, prevX, prevZ, moveDirX = 0, moveDirZ = 0) {
    for (let iter = 0; iter < 2; iter++) {
      // 1. Unlocked machines (solid central chassis; all loading pads stay outside this radius)
      for (const m of machines) {
        if (!m.unlocked) continue;
        const mRad = m.type === 'simd' ? 1.55 : (m.type === 'mux' ? 1.15 : 0.92);
        const minD = mRad + actorRadius;
        const dx = pos.x - m.pos.x;
        const dz = pos.z - m.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD) {
          const d = Math.sqrt(d2);
          let nx = d > 0.001 ? dx / d : 0;
          let nz = d > 0.001 ? dz / d : 1;
          const push = minD - d;
          pos.x += nx * push;
          pos.z += nz * push;
          // Gentle tangential slide nudge if walking head-on into center so you curve smoothly around it
          if (moveDirX !== 0 || moveDirZ !== 0) {
            const cross = moveDirX * nz - moveDirZ * nx;
            const sign = cross >= 0 ? 1 : -1;
            pos.x += -nz * sign * push * 0.45;
            pos.z += nx * sign * push * 0.45;
          }
        }
      }
      // 2. Spawner pedestals (tray pad sits at +1.15x, well clear of 0.60 + 0.42 = 1.02)
      for (const sp of spawners) {
        if (!ISLANDS[sp.islandId].unlocked) continue;
        const minD = 0.6 + actorRadius;
        const dx = pos.x - sp.pos.x;
        const dz = pos.z - sp.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD) {
          const d = Math.sqrt(d2);
          const nx = d > 0.001 ? dx / d : 1;
          const nz = d > 0.001 ? dz / d : 0;
          pos.x += nx * (minD - d);
          pos.z += nz * (minD - d);
        }
      }
      // 3. Ship dock rear barrier (prevents walking into truck/water while dropPos at z-0.8 stays wide open)
      for (const dock of shipDocks) {
        if (!ISLANDS[dock.islandId].unlocked) continue;
        const oz = dock.pos.z + 0.72;
        const minD = 0.92 + actorRadius;
        const dx = pos.x - dock.pos.x;
        const dz = pos.z - oz;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD) {
          const d = Math.sqrt(d2);
          const nx = d > 0.001 ? dx / d : 0;
          const nz = d > 0.001 ? dz / d : -1;
          pos.x += nx * (minD - d);
          pos.z += nz * (minD - d);
        }
      }
    }
    if (!isPointWalkable(pos.x, pos.z)) {
      if (isPointWalkable(pos.x, prevZ)) pos.z = prevZ;
      else if (isPointWalkable(prevX, pos.z)) pos.x = prevX;
      else { pos.x = prevX; pos.z = prevZ; }
    }
  }

  ISLANDS.forEach((isl) => {
    if (isl.disabled) return;
    const baseY = isl.y || 0;
    const g = new THREE.Group();
    g.position.set(isl.cx, baseY, isl.cz);
    if (baseY > 0) {
      const pylonH = baseY + 4;
      const pylonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.45 });
      const collarMat = new THREE.MeshStandardMaterial({ color: isl.rimHex, emissive: isl.rimHex, emissiveIntensity: 0.75, roughness: 0.3 });
      const px = isl.w * 0.42, pz = isl.d * 0.40;
      [[-px, -pz], [px, -pz], [-px, pz], [px, pz]].forEach(([cx, cz]) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.15, pylonH, 10), pylonMat);
        col.position.set(cx, -1.4 - pylonH * 0.5, cz);
        g.add(col);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.14, 8, 18), collarMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(cx, -2.6, cz);
        g.add(ring);
      });
    }

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(isl.w, 1.4, isl.d),
      new THREE.MeshStandardMaterial({ map: makeFloorTexture(isl.floorHex, isl.gridHex, Math.round(isl.w * 0.65), Math.round(isl.d * 0.65)), roughness: 0.85 })
    );
    deck.position.y = -0.7;
    deck.receiveShadow = true;
    g.add(deck);

    const trimMat = new THREE.MeshStandardMaterial({ color: isl.rimHex, emissive: isl.rimHex, emissiveIntensity: 0.28, roughness: 0.4 });
    [
      [isl.w + 0.3, 0.24, 0.24, 0, 0.08, -isl.d / 2],
      [isl.w + 0.3, 0.24, 0.24, 0, 0.08,  isl.d / 2],
      [0.24, 0.24, isl.d + 0.3, -isl.w / 2, 0.08, 0],
      [0.24, 0.24, isl.d + 0.3,  isl.w / 2, 0.08, 0],
    ].forEach(([w, h, d, x, y, z]) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
      bar.position.set(x, y, z);
      g.add(bar);
    });

    if (isl.disabled || (isl.id >= 11 && !isl.unlocked)) g.visible = false;
    scene.add(g);
    isl.group = g;
    if (isl.unlocked) {
      addWalkRect(isl.cx - isl.w / 2 + 0.7, isl.cx + isl.w / 2 - 0.7, isl.cz - isl.d / 2 + 0.7, isl.cz + isl.d / 2 - 0.7, baseY, baseY);
    }
  });

  const bridges = [];
  function createBridgeObject(cfg) {
    const g = new THREE.Group();
    const dx = cfg.x2 - cfg.x1;
    const dz = cfg.z2 - cfg.z1;
    const len = Math.hypot(dx, dz);
    const planks = [];
    const numPlanks = 7;
    const isHoriz = Math.abs(dx) > Math.abs(dz);
    const plankW = isHoriz ? (len / numPlanks) * 0.86 : 4.2;
    const plankD = isHoriz ? 4.2 : (len / numPlanks) * 0.86;

    const plankMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.2 });
    const railMat = new THREE.MeshStandardMaterial({ color: cfg.colorHex, emissive: cfg.colorHex, emissiveIntensity: 0.55, roughness: 0.3 });

    for (let i = 0; i < numPlanks; i++) {
      const frac = (i + 0.5) / numPlanks;
      const px = cfg.x1 + dx * frac;
      const pz = cfg.z1 + dz * frac;
      const pg = new THREE.Group();
      pg.position.set(px, -0.1, pz);

      const slab = new THREE.Mesh(new THREE.BoxGeometry(plankW, 0.28, plankD), plankMat);
      slab.receiveShadow = true;
      slab.castShadow = true;
      pg.add(slab);

      const r1 = new THREE.Mesh(new THREE.BoxGeometry(isHoriz ? plankW : 0.16, 0.34, isHoriz ? 0.16 : plankD), railMat);
      const r2 = r1.clone();
      if (isHoriz) { r1.position.set(0, 0.24, -2.0); r2.position.set(0, 0.24, 2.0); }
      else { r1.position.set(-2.0, 0.24, 0); r2.position.set(2.0, 0.24, 0); }
      pg.add(r1, r2);

      pg.scale.setScalar(0.001);
      pg.visible = false;
      g.add(pg);
      planks.push({ group: pg, delay: i * 0.08, t: 0 });
    }
    scene.add(g);

    const bObj = {
      group: g, planks, open: false, opening: false, elapsed: 0,
      walkRect: isHoriz
        ? { minX: Math.min(cfg.x1, cfg.x2) - 1.4, maxX: Math.max(cfg.x1, cfg.x2) + 1.4, minZ: cfg.z1 - 1.85, maxZ: cfg.z1 + 1.85 }
        : { minX: cfg.x1 - 1.85, maxX: cfg.x1 + 1.85, minZ: Math.min(cfg.z1, cfg.z2) - 1.4, maxZ: Math.max(cfg.z1, cfg.z2) + 1.4 },
    };
    bridges.push(bObj);
    return bObj;
  }

  const bridge1to2 = createBridgeObject({ x1: 11,  z1: 0,   x2: 17,  z2: 0,   colorHex: 0xf97316 });
  const bridge2to3 = createBridgeObject({ x1: 43,  z1: 0,   x2: 49,  z2: 0,   colorHex: 0x2dd4bf });
  const bridge3to4 = createBridgeObject({ x1: 79,  z1: 0,   x2: 85,  z2: 0,   colorHex: 0xfacc15 });
  const bridge4to5 = createBridgeObject({ x1: 102, z1: -14, x2: 102, z2: -20, colorHex: 0x06b6d4 });
  const bridge5to6 = createBridgeObject({ x1: 84,  z1: -36, x2: 78,  z2: -36, colorHex: 0xec4899 });
  const bridge6to7 = createBridgeObject({ x1: 42,  z1: -36, x2: 36,  z2: -36, colorHex: 0x10b981 });
  const bridge7to8 = createBridgeObject({ x1: -2,  z1: -36, x2: -8,  z2: -36, colorHex: 0xfacc15 });
  const bridge8to9 = createBridgeObject({ x1: -48, z1: -36, x2: -56, z2: -36, colorHex: 0x22c55e });

  function createSkyRampObject({ x1, y1, z1, x2, y2, z2, colorHex, open = true }) {
    const g = new THREE.Group();
    const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
    const horizLen = Math.hypot(dx, dz);
    const fullLen = Math.hypot(horizLen, dy);
    const midX = (x1 + x2) * 0.5, midY = (y1 + y2) * 0.5, midZ = (z1 + z2) * 0.5;
    const rampW = 4.8;

    const pivot = new THREE.Group();
    pivot.position.set(midX, midY - 0.14, midZ);
    const yaw = Math.atan2(-dz, dx);
    const pitch = Math.atan2(dy, horizLen);
    pivot.rotation.y = yaw;
    pivot.rotation.z = pitch;

    const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.35 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(fullLen + 0.6, 0.32, rampW), deckMat);
    slab.receiveShadow = true;
    pivot.add(slab);

    const railMat = new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.75, roughness: 0.25 });
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(fullLen + 0.6, 0.42, 0.22), railMat);
    r1.position.set(0, 0.34, -rampW * 0.5 + 0.12);
    const r2 = r1.clone();
    r2.position.z = rampW * 0.5 - 0.12;
    pivot.add(r1, r2);

    // Glowing guide chevrons along the ramp deck
    const steps = Math.max(4, Math.floor(fullLen / 3.2));
    for (let i = 0; i < steps; i++) {
      const fx = -fullLen * 0.42 + (fullLen * 0.84) * (i / Math.max(1, steps - 1));
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, rampW * 0.56), railMat);
      strip.position.set(fx, 0.18, 0);
      pivot.add(strip);
    }
    g.add(pivot);
    g.visible = !!open;
    scene.add(g);

    const isXAxis = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
    const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
    const minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);
    const yAtMinX = x1 <= x2 ? y1 : y2;
    const yAtMaxX = x1 <= x2 ? y2 : y1;
    const yAtMinZ = z1 <= z2 ? y1 : y2;
    const yAtMaxZ = z1 <= z2 ? y2 : y1;
    const rampObj = {
      group: g,
      open: !!open,
      _walkRectAdded: false,
      unlock() {
        this.open = true;
        g.visible = true;
        if (!this._walkRectAdded) {
          this._walkRectAdded = true;
          if (isXAxis) {
            addWalkRect(minX - 1.6, maxX + 1.6, z1 - 2.5, z1 + 2.5, yAtMinX, yAtMaxX, 'x');
          } else {
            addWalkRect(x1 - 2.5, x1 + 2.5, minZ - 1.6, maxZ + 1.6, yAtMinZ, yAtMaxZ, 'z');
          }
        }
      },
    };
    if (open) rampObj.unlock();
    return rampObj;
  }

  // Ground-level Tropical Timber & Bamboo Bridges for Agrarian Prehistoric Era (LVL 9 -> LVL 16)
  const agrBridge11to12 = createBridgeObject({ x1: -94,  z1: -36, x2: -102, z2: -36, colorHex: 0xeab308 });
  const agrBridge12to13 = createBridgeObject({ x1: -140, z1: -36, x2: -148, z2: -36, colorHex: 0xf59e0b });
  const agrBridge13to14 = createBridgeObject({ x1: -186, z1: -36, x2: -194, z2: -36, colorHex: 0xf97316 });
  const agrBridge14to15 = createBridgeObject({ x1: -213, z1: -53, x2: -213, z2: -61, colorHex: 0x14b8a6 });
  const agrBridge15to16 = createBridgeObject({ x1: -194, z1: -78, x2: -186, z2: -78, colorHex: 0x84cc16 });
  const agrBridge16to17 = createBridgeObject({ x1: -148, z1: -78, x2: -140, z2: -78, colorHex: 0xd97706 });
  const agrBridge17to18 = createBridgeObject({ x1: -102, z1: -78, x2: -94,  z2: -78, colorHex: 0x10b981 });

  const BRIDGE_BY_ISLAND = {
    1: bridge1to2, 2: bridge2to3, 3: bridge3to4, 4: bridge4to5,
    5: bridge5to6, 6: bridge6to7, 7: bridge7to8,
    11: bridge8to9, 12: agrBridge11to12, 13: agrBridge12to13, 14: agrBridge13to14,
    15: agrBridge14to15, 16: agrBridge15to16, 17: agrBridge16to17, 18: agrBridge17to18,
  };

  function openBridgeAndIsland(bridgeObj, islandId, silent = false) {
    if (bridgeObj) {
      if (typeof bridgeObj.unlock === 'function') {
        bridgeObj.unlock();
      } else {
        if (!bridgeObj.open) {
          bridgeObj.open = true;
          bridgeObj.opening = true;
          bridgeObj.elapsed = 0;
        }
        if (!bridgeObj._walkRectAdded) {
          bridgeObj._walkRectAdded = true;
          addWalkRect(bridgeObj.walkRect.minX, bridgeObj.walkRect.maxX, bridgeObj.walkRect.minZ, bridgeObj.walkRect.maxZ);
        }
      }
    }

    const isl = ISLANDS[islandId];
    if (isl) {
      isl.unlocked = true;
      if (isl.group) isl.group.visible = true;
      const baseY = isl.y || 0;
      if (!isl._walkRectAdded) {
        isl._walkRectAdded = true;
        addWalkRect(isl.cx - isl.w / 2 + 0.7, isl.cx + isl.w / 2 - 0.7, isl.cz - isl.d / 2 + 0.7, isl.cz + isl.d / 2 - 0.7, baseY, baseY);
      }
    }
    state.maxUnlockedIsland = Math.max(state.maxUnlockedIsland, islandId);
    if (!silent) sfxBridgeOpen();
  }

  /* =========================================================================
     ARTICULATED ROBOTS, FORKLIFTS, CARGO DRONES & REDESIGNED MK-IV MECH SUIT
     ========================================================================= */
  function createRobot(opts) {
    const {
      bodyColor = 0x3b82f6, trimColor = 0x1d4ed8,
      eyeColor = 0x38bdf8, antennaColor = 0xfacc15,
      scale = 1, hat = false,
    } = opts;

    const root = new THREE.Group();
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 20),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.32 })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    root.add(shadowDisc);

    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 0.78;
    root.add(torsoGroup);

    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.48, 0.74, 16),
      new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.28, metalness: 0.18 })
    );
    torso.castShadow = true;
    torsoGroup.add(torso);

    const chestPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.34, 0.16),
      new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.32, metalness: 0.25 })
    );
    chestPlate.position.set(0, 0.06, 0.38);
    torsoGroup.add(chestPlate);

    const coreLight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.06, 14),
      new THREE.MeshStandardMaterial({ color: eyeColor, emissive: eyeColor, emissiveIntensity: 0.9 })
    );
    coreLight.rotation.x = Math.PI / 2;
    coreLight.position.set(0, 0.06, 0.47);
    torsoGroup.add(coreLight);

    const packBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 0.56, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.3 })
    );
    packBase.position.set(0, 0.04, -0.46);
    packBase.castShadow = true;
    torsoGroup.add(packBase);

    const packShelf = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.12, 0.54),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.35 })
    );
    packShelf.position.set(0, -0.14, -0.64);
    packShelf.castShadow = true;
    torsoGroup.add(packShelf);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.68, 0);
    torsoGroup.add(headGroup);

    const headShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.1 })
    );
    headShell.scale.set(1.06, 0.88, 0.96);
    headShell.castShadow = true;
    headGroup.add(headShell);

    const earGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.14, 12);
    const earMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.3, metalness: 0.2 });
    const earL = new THREE.Mesh(earGeo, earMat);
    earL.rotation.z = Math.PI / 2; earL.position.set(-0.5, 0, 0);
    const earR = earL.clone(); earR.position.x = 0.5;
    headGroup.add(earL, earR);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.34, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.6 })
    );
    visor.position.set(0, 0.01, 0.34);
    headGroup.add(visor);

    const eyeGeo = new THREE.BoxGeometry(0.14, 0.14, 0.05);
    const eyeMat = new THREE.MeshStandardMaterial({ color: eyeColor, emissive: eyeColor, emissiveIntensity: 1.0 });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.16, 0.02, 0.46);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat); eyeR.position.set(0.16, 0.02, 0.46);
    headGroup.add(eyeL, eyeR);

    const antStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 0.32, 8),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 })
    );
    antStem.position.set(0, 0.52, 0);
    headGroup.add(antStem);

    const antOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 12, 10),
      new THREE.MeshStandardMaterial({ color: antennaColor, emissive: antennaColor, emissiveIntensity: 0.85 })
    );
    antOrb.position.set(0, 0.7, 0);
    headGroup.add(antOrb);

    if (hat) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.15 })
      );
      dome.position.set(0, 0.22, 0);
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.54, 0.09, 16),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3 })
      );
      brim.position.set(0, 0.24, 0.06);
      headGroup.add(dome, brim);
    }

    const armGeo = new THREE.CylinderGeometry(0.1, 0.09, 0.48, 10);
    const armMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 });
    const handGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const handMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.35 });

    const armL = new THREE.Group(); armL.position.set(-0.52, 0.16, 0);
    const aLM = new THREE.Mesh(armGeo, armMat); aLM.position.y = -0.18; aLM.castShadow = true;
    const hL = new THREE.Mesh(handGeo, handMat); hL.position.y = -0.44;
    armL.add(aLM, hL);

    const armR = new THREE.Group(); armR.position.set(0.52, 0.16, 0);
    const aRM = new THREE.Mesh(armGeo, armMat); aRM.position.y = -0.18; aRM.castShadow = true;
    const hR = new THREE.Mesh(handGeo, handMat); hR.position.y = -0.44;
    armR.add(aRM, hR);
    torsoGroup.add(armL, armR);

    const legGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.36, 10);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
    const footGeo = new THREE.BoxGeometry(0.24, 0.14, 0.34);
    const footMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.35 });

    const legL = new THREE.Group(); legL.position.set(-0.21, 0.38, 0);
    const lM = new THREE.Mesh(legGeo, legMat); lM.position.y = -0.16;
    const fL = new THREE.Mesh(footGeo, footMat); fL.position.set(0, -0.32, 0.05); fL.castShadow = true;
    legL.add(lM, fL);

    const legR = new THREE.Group(); legR.position.set(0.21, 0.38, 0);
    const rM = new THREE.Mesh(legGeo, legMat); rM.position.y = -0.16;
    const fR = new THREE.Mesh(footGeo, footMat); fR.position.set(0, -0.32, 0.05); fR.castShadow = true;
    legR.add(rM, fR);

    root.add(legL, legR);
    root.scale.setScalar(scale);
    scene.add(root);

    return { root, kind: 'robot', torsoGroup, headGroup, torso, chestPlate, coreLight, headShell, earMat, visor, eyeMat, eyeL, eyeR, antStem, antOrb, armL, armR, armMat, handMat, legL, legR, legMat, footMat, blinkTimer: 1.5 + Math.random() * 2.5 };
  }

  function createForkliftModel() {
    const root = new THREE.Group();
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.7 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 1.1 });

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.05, 20), new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.38 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03;
    root.add(shadow);

    // Main body + rear counterweight
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 1.55), yellowMat);
    body.position.set(0, 0.54, -0.15); body.castShadow = true;
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.28, 0.38), darkMat);
    bumper.position.set(0, 0.42, -0.82);
    root.add(body, bumper);

    // Roll cage
    const postGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.95, 8);
    [[-0.48, 1.28, 0.35], [0.48, 1.28, 0.35], [-0.48, 1.28, -0.62], [0.48, 1.28, -0.62]].forEach(([px, py, pz]) => {
      const p = new THREE.Mesh(postGeo, darkMat); p.position.set(px, py, pz); root.add(p);
    });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 1.1), darkMat);
    roof.position.set(0, 1.76, -0.14); roof.castShadow = true;
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.16, 12), beaconMat);
    beacon.position.set(0, 1.88, -0.14);
    root.add(roof, beacon);

    // Vertical lifting mast + twin steel forks out front
    const mastL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.65, 0.12), darkMat); mastL.position.set(-0.32, 1.0, 0.72);
    const mastR = mastL.clone(); mastR.position.x = 0.32;
    const forkGroup = new THREE.Group();
    forkGroup.position.set(0, 0.26, 0.8);
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.32, 0.1), darkMat);
    const forkL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.95), steelMat); forkL.position.set(-0.24, -0.1, 0.48);
    const forkR = forkL.clone(); forkR.position.x = 0.24;
    forkGroup.add(carriage, forkL, forkR);
    root.add(mastL, mastR, forkGroup);

    // 4 wheels
    const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.18, 14);
    const wheels = [];
    [[-0.6, 0.24, 0.45], [0.6, 0.24, 0.45], [-0.6, 0.24, -0.58], [0.6, 0.24, -0.58]].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, darkMat);
      w.rotation.z = Math.PI / 2; w.position.set(wx, wy, wz); w.castShadow = true;
      root.add(w); wheels.push(w);
    });

    scene.add(root);
    return { root, kind: 'forklift', forkGroup, beacon, wheels };
  }

  function createDroneModel() {
    const root = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.22, metalness: 0.55 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 1.2 });

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 18), new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.26 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03;
    root.add(shadow);

    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = 2.65;
    root.add(bodyGroup);

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.38, 0.32, 8), hullMat);
    core.castShadow = true;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), glowMat);
    eye.position.set(0, 0.02, 0.42);
    bodyGroup.add(core, eye);

    const rotors = [];
    const armGeo = new THREE.BoxGeometry(0.1, 0.08, 0.82);
    const rotorGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.03, 14);
    const rotorMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.55 });
    [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([sx, sz]) => {
      const arm = new THREE.Mesh(armGeo, darkMat);
      arm.position.set(sx * 0.42, 0.06, sz * 0.42);
      arm.rotation.y = Math.atan2(sx, sz);
      bodyGroup.add(arm);
      const rot = new THREE.Mesh(rotorGeo, rotorMat);
      rot.position.set(sx * 0.68, 0.14, sz * 0.68);
      bodyGroup.add(rot);
      rotors.push(rot);
    });

    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.35, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    beam.position.y = -0.82;
    bodyGroup.add(beam);

    scene.add(root);
    return { root, kind: 'drone', bodyGroup, rotors, beam };
  }

  /* =========================================================================
     REDESIGNED MK-IV HULKBUSTER SIMD MECH SUIT (High-detail 3D Exo-Mech!)
     ========================================================================= */
  function createMegaSuit() {
    const root = new THREE.Group();
    const crimsonMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.22, metalness: 0.52 });
    const darkRedMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.3, metalness: 0.48 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.2, metalness: 0.72 });
    const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.68 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.85 });
    const arcMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x38bdf8, emissiveIntensity: 1.6 });
    const thrustMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending });

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.75, 28),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.46 })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    root.add(shadowDisc);

    // Armored Pelvis / Waist Hydraulic Core
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.58, 0.45, 8), titaniumMat);
    pelvis.position.y = 1.12; pelvis.castShadow = true;
    const beltGold = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 1.05), goldMat);
    beltGold.position.set(0, 1.15, 0.04);
    root.add(pelvis, beltGold);

    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 1.88;
    root.add(torsoGroup);

    // Sculpted Upper Chest Chassis (layered crimson & titanium)
    const torsoCore = new THREE.Mesh(new THREE.BoxGeometry(1.92, 1.42, 1.38), crimsonMat);
    torsoCore.castShadow = true;
    const upperCollar = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.36, 1.52), darkRedMat);
    upperCollar.position.set(0, 0.68, -0.02); upperCollar.castShadow = true;
    const ribL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.95, 1.42), goldMat); ribL.position.set(-0.92, -0.05, 0.02);
    const ribR = ribL.clone(); ribR.position.x = 0.92;
    torsoGroup.add(torsoCore, upperCollar, ribL, ribR);

    // Glowing Pilot Cockpit Interior (visible when hatch opens)
    const cockpitGlow = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.96, 0.38),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x38bdf8, emissiveIntensity: 1.0 })
    );
    cockpitGlow.position.set(0, 0.02, 0.56);
    torsoGroup.add(cockpitGlow);

    // Articulated Front Chest Hatch with Hexagonal Arc Reactor + Bloom Halo
    const hatchPivot = new THREE.Group();
    hatchPivot.position.set(0, -0.52, 0.72);
    const chestArmor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.08, 0.26), goldMat);
    chestArmor.position.set(0, 0.54, 0.08); chestArmor.castShadow = true;
    const chestV = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.52, 0.14), crimsonMat);
    chestV.position.set(0, 0.72, 0.18);
    const reactorRing = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.14, 6), titaniumMat);
    reactorRing.rotation.x = Math.PI / 2; reactorRing.position.set(0, 0.56, 0.22);
    const arcReactor = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.16, 6), arcMat);
    arcReactor.rotation.x = Math.PI / 2; arcReactor.position.set(0, 0.56, 0.25);
    const reactorGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSpriteTex, color: 0x38bdf8, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    reactorGlow.scale.set(1.45, 1.45, 1);
    reactorGlow.position.set(0, 0.56, 0.42);
    hatchPivot.add(chestArmor, chestV, reactorRing, arcReactor, reactorGlow);
    torsoGroup.add(hatchPivot);

    // Dual Shoulder Sensor Pods / Micro-Cannon Turrets
    [-0.95, 0.95].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.62), titaniumMat);
      pod.position.set(sx, 0.98, -0.05); pod.castShadow = true;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12), arcMat);
      lens.rotation.x = Math.PI / 2; lens.position.set(sx, 0.98, 0.28);
      torsoGroup.add(pod, lens);
    });

    // Twin Rear Jetpack Thrusters + Animated Exhaust Cones + Heavy 4-Lane Cargo Rack
    const thrusters = [];
    [-0.62, 0.62].forEach((tx) => {
      const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 1.05, 12), titaniumMat);
      pack.position.set(tx, 0.22, -0.88); pack.rotation.x = 0.22; pack.castShadow = true;
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.22, 12), goldMat);
      nozzle.position.set(tx, -0.32, -1.0); nozzle.rotation.x = 0.22;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.75, 10), thrustMat);
      flame.rotation.x = Math.PI + 0.22;
      flame.position.set(tx, -0.74, -1.1);
      torsoGroup.add(pack, nozzle, flame);
      thrusters.push(flame);
    });

    const backRack = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.24, 1.4), titaniumMat);
    backRack.position.set(0, -0.32, -1.32); backRack.castShadow = true;
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.12, 0.14), goldMat);
    backTrim.position.set(0, -0.22, -2.0);
    torsoGroup.add(backRack, backTrim);

    // Sculpted Armored Helmet with Recessed Glowing Visor Slit
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.04, 0.08);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.58, 20, 14), crimsonMat);
    dome.scale.set(1.12, 0.86, 1.08); dome.castShadow = true;
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.78), goldMat);
    crest.position.set(0, 0.44, -0.04);
    const faceplate = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.5, 0.32), goldMat);
    faceplate.position.set(0, -0.04, 0.42);
    const jawGuard = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.28), crimsonMat);
    jawGuard.position.set(0, -0.26, 0.48);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.085, 0.08), arcMat);
    eyeL.position.set(-0.2, 0.04, 0.6); eyeL.rotation.z = -0.1;
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.085, 0.08), arcMat);
    eyeR.position.set(0.2, 0.04, 0.6); eyeR.rotation.z = 0.1;
    headGroup.add(dome, crest, faceplate, jawGuard, eyeL, eyeR);
    torsoGroup.add(headGroup);

    // Heavy Hydraulic Piston Arms + Oversized Repulsor Gauntlets & Cargo Claws
    function buildMechArm(side) {
      const arm = new THREE.Group();
      arm.position.set(side * 1.42, 0.42, 0);
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), crimsonMat);
      pauldron.scale.set(1.05, 0.92, 1.18); pauldron.castShadow = true;
      const pStripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 1.24), goldMat);
      pStripe.position.set(side * 0.12, 0.1, 0);
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.95, 10), chromeMat);
      piston.position.set(0, -0.58, 0);
      const bicep = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.78, 12), titaniumMat);
      bicep.position.set(0, -0.55, 0); bicep.castShadow = true;
      const gauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.68, 0.72), crimsonMat);
      gauntlet.position.set(0, -1.24, 0.08); gauntlet.castShadow = true;
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.76), goldMat);
      cuff.position.set(0, -0.94, 0.08);
      const repulsor = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), arcMat);
      repulsor.position.set(0, -1.58, 0.08);
      // Twin mechanical grabber claws
      const claw1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.24), chromeMat);
      claw1.position.set(-0.2, -1.66, 0.24);
      const claw2 = claw1.clone(); claw2.position.x = 0.2;
      arm.add(pauldron, pStripe, piston, bicep, gauntlet, cuff, repulsor, claw1, claw2);
      return arm;
    }
    const armL = buildMechArm(-1);
    const armR = buildMechArm(1);
    torsoGroup.add(armL, armR);

    // Heavy Stomping Mech Legs (Thigh Armor + Hydraulic Knee + Flared Shin + Wide Boot)
    function buildMechLeg(side) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.58, 1.05, 0);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.62), crimsonMat);
      thigh.position.y = -0.24; thigh.castShadow = true;
      const knee = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.6, 12), goldMat);
      knee.rotation.z = Math.PI / 2; knee.position.set(0, -0.54, 0.08);
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.68), darkRedMat);
      shin.position.set(0, -0.78, 0.04); shin.castShadow = true;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.28, 1.02), goldMat);
      boot.position.set(0, -0.96, 0.16); boot.castShadow = true;
      const toeGuard = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.2, 0.34), titaniumMat);
      toeGuard.position.set(0, -0.98, 0.58);
      leg.add(thigh, knee, shin, boot, toeGuard);
      return leg;
    }
    const legL = buildMechLeg(-1);
    const legR = buildMechLeg(1);

    root.add(legL, legR);
    root.visible = false;
    scene.add(root);

    return { root, torsoGroup, headGroup, hatchPivot, eyeL, eyeR, armL, armR, legL, legR, thrusters, reactorGlow, blinkTimer: 3.0 };
  }

  function animateRobot(char, isMoving, walkCycle, dt, baseY = 0.78, isHeavy = false) {
    char.blinkTimer -= dt;
    if (char.blinkTimer <= 0) char.blinkTimer = 2.4 + Math.random() * 2.6;
    const blinking = !isHeavy && char.blinkTimer < 0.11;
    char.eyeL.scale.y = blinking ? 0.18 : 1;
    char.eyeR.scale.y = blinking ? 0.18 : 1;

    if (isMoving) {
      const s = Math.sin(walkCycle);
      const stride = isHeavy ? 0.54 : 0.78;
      char.legL.rotation.x = s * stride;
      char.legR.rotation.x = -s * stride;
      char.armL.rotation.x = -s * (isHeavy ? 0.44 : 0.65);
      char.armR.rotation.x = s * (isHeavy ? 0.44 : 0.65);
      char.torsoGroup.position.y = baseY + Math.abs(s) * (isHeavy ? 0.18 : 0.11);
      char.torsoGroup.rotation.x = isHeavy ? 0.08 : 0.12;
      char.torsoGroup.rotation.z = s * (isHeavy ? 0.07 : 0.06);
    } else {
      char.legL.rotation.x *= 0.8;
      char.legR.rotation.x *= 0.8;
      char.armL.rotation.x *= 0.8;
      char.armR.rotation.x *= 0.8;
      char.torsoGroup.position.y += (baseY + Math.sin(performance.now() * 0.004) * 0.035 - char.torsoGroup.position.y) * 0.18;
      char.torsoGroup.rotation.x *= 0.85;
      char.torsoGroup.rotation.z *= 0.85;
    }

    if (isHeavy && char.thrusters) {
      const pulse = (isMoving ? 1.25 : 0.55) + Math.sin(performance.now() * 0.02) * 0.2;
      char.thrusters.forEach((f) => { f.scale.set(1, pulse, 1); });
      if (char.reactorGlow) {
        const gs = 1.35 + Math.sin(performance.now() * 0.008) * 0.2;
        char.reactorGlow.scale.set(gs, gs, 1);
      }
    }
  }

  /* =========================================================================
     HELPERS: COLOUR-CODED PADS, LABELS, CUSTOM 3D MACHINES & CONVEYOR BELTS
     ========================================================================= */
  const floatLayer = document.getElementById('float-layer');
  const worldLabels = [];
  const floatingTexts = [];
  const flyItems = [];
  const conveyors = [];
  const gantryCranes = [];
  const tmpVec = new THREE.Vector3();

  function projectToScreen(worldPos) {
    tmpVec.copy(worldPos).project(camera);
    return {
      x: (tmpVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-tmpVec.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  function spawnFloatText(worldPos, text, color = '#fde047') {
    if (worldPos && typeof player !== 'undefined' && player && player.pos && Math.hypot(worldPos.x - player.pos.x, worldPos.z - player.pos.z) > 32) return;
    const el = document.createElement('div');
    el.className = 'float-pop';
    el.textContent = text;
    el.style.color = color;
    floatLayer.appendChild(el);
    floatingTexts.push({ el, pos: worldPos.clone(), t: 0, dur: 1.35 });
  }

  function createWorldLabel(pos, title, sub, kindClass = '', borderColorHex = null) {
    const el = document.createElement('div');
    el.className = 'pad-label' + (kindClass ? ' ' + kindClass : '');
    if (borderColorHex !== null) {
      el.style.borderColor = typeof borderColorHex === 'number' ? hexStr(borderColorHex) : borderColorHex;
    }
    const tNode = document.createElement('span'); tNode.textContent = title;
    const sNode = document.createElement('span'); sNode.className = 'sub'; sNode.textContent = sub;
    if (borderColorHex !== null) {
      sNode.style.color = typeof borderColorHex === 'number' ? hexStr(borderColorHex) : borderColorHex;
    }
    el.appendChild(tNode); el.appendChild(sNode);
    floatLayer.appendChild(el);
    const obj = { el, tNode, sNode, pos: pos.clone(), visible: true };
    worldLabels.push(obj);
    return obj;
  }

  function launchFlyItem(mesh, startPos, targetPos, duration, arcHeight, onDone, loopRadius = 0) {
    scene.add(mesh);
    flyItems.push({ mesh, start: startPos.clone(), end: targetPos.clone(), t: 0, dur: duration, arc: arcHeight, loopRadius, onDone });
  }

  const padDecalCache = {};
  function getPadDecalTexture(label, stripes, borderHex) {
    const key = `${label}|${(stripes || []).join(',')}|${borderHex}`;
    if (padDecalCache[key]) return padDecalCache[key];
    const c = document.createElement('canvas');
    c.width = 192; c.height = 192;
    const g = c.getContext('2d');
    g.save();
    g.beginPath();
    g.arc(96, 96, 90, 0, Math.PI * 2);
    g.clip();
    const cols = stripes && stripes.length > 0 ? stripes : [borderHex];
    const sw = 192 / cols.length;
    for (let i = 0; i < cols.length; i++) {
      g.fillStyle = cols[i];
      g.fillRect(Math.floor(i * sw), 0, Math.ceil(sw) + 1, 192);
    }
    // Dark translucent center disc so the number pops sharply
    g.fillStyle = 'rgba(15, 23, 42, 0.52)';
    g.beginPath();
    g.arc(96, 96, 62, 0, Math.PI * 2);
    g.fill();
    g.restore();

    g.strokeStyle = '#ffffff';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(96, 96, 88, 0, Math.PI * 2);
    g.stroke();

    g.fillStyle = '#ffffff';
    const fs = label.length >= 4 ? 46 : label.length === 3 ? 58 : label.length === 2 ? 72 : 88;
    g.font = `900 ${fs}px Inter, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 96, 100);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    padDecalCache[key] = tex;
    return tex;
  }

  function createFloorPad(x, z, radius, colorHex, ringHex, badgeKind = null, baseY = 0) {
    const g = new THREE.Group();
    g.position.set(x, baseY + 0.02, z);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.06, 28),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.7, transparent: true, opacity: badgeKind ? 0.28 : 0.5 })
    );
    base.receiveShadow = true;
    g.add(base);

    let decalMat = null;
    if (badgeKind && BIT_DEF[badgeKind]) {
      const def = BIT_DEF[badgeKind];
      const tex = getPadDecalTexture(def.label, def.stripes, def.hex);
      decalMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, depthWrite: false });
      const decal = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.14, 32), decalMat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.y = 0.045;
      g.add(decal);
    }

    const ringMat = new THREE.MeshBasicMaterial({ color: ringHex, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.16, radius, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(ring);

    // Expanding guidance halo ring (hidden unless this pad is actively needed for current order!)
    const pulseMat = new THREE.MeshBasicMaterial({
      color: ringHex, side: THREE.DoubleSide, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const pulseRing = new THREE.Mesh(new THREE.RingGeometry(radius - 0.08, radius + 0.18, 32), pulseMat);
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.06;
    g.add(pulseRing);

    const glowSprMat = new THREE.SpriteMaterial({
      map: glowSpriteTex, color: ringHex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const glowSpr = new THREE.Sprite(glowSprMat);
    glowSpr.scale.set(radius * 2.8, radius * 2.8, 1);
    glowSpr.position.y = 0.18;
    g.add(glowSpr);

    scene.add(g);
    return { group: g, base, ring, ringMat, decalMat, pulseRing, pulseMat, glowSpr, glowSprMat, radius };
  }

  function createProgressRing(x, z, radius, colorHex = 0xfacc15, baseY = 0) {
    const g = new THREE.Group();
    g.position.set(x, baseY + 0.07, z);
    const bg = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.22, radius, 32),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    bg.rotation.x = -Math.PI / 2;
    g.add(bg);
    const fill = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.2, radius - 0.02, 32, 1, 0, 0.01),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.01;
    g.add(fill);
    scene.add(g);
    return {
      group: g,
      setProgress(p) {
        fill.geometry.dispose();
        const ang = Math.max(0.01, Math.min(1, p) * Math.PI * 2);
        fill.geometry = new THREE.RingGeometry(radius - 0.2, radius - 0.02, 32, 1, 0, ang);
      }
    };
  }

  function createSpawnerModel(x, z, kind) {
    const def = BIT_DEF[kind];
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.44, 2.0),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    pedestal.position.y = 0.22; pedestal.castShadow = true; pedestal.receiveShadow = true;
    g.add(pedestal);
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(2.08, 0.14, 2.08),
      new THREE.MeshStandardMaterial({ color: def.color, emissive: def.emissive, emissiveIntensity: 0.45 })
    );
    trim.position.y = 0.44;
    g.add(trim);
    const emitter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.74, 1.0, 16),
      new THREE.MeshStandardMaterial({ color: def.color, emissive: def.emissive, emissiveIntensity: 0.35, roughness: 0.25 })
    );
    emitter.position.set(-0.45, 0.88, -0.45); emitter.castShadow = true;
    g.add(emitter);

    // Laser-Grid Slicer Arch over output tray
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 });
    const pylonL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.65, 0.16), pylonMat);
    pylonL.position.set(1.15, 0.82, -0.85);
    const pylonR = pylonL.clone();
    pylonR.position.set(1.15, 0.82, 0.85);
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 1.88), pylonMat);
    crossBar.position.set(1.15, 1.64, 0);
    const laserMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });
    const laserBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.66), laserMat);
    laserBar.position.set(1.15, 1.05, 0);
    const laserBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(1.64, 0.85),
      new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    laserBeam.rotation.y = Math.PI / 2;
    laserBeam.position.set(1.15, 0.75, 0);
    g.add(pylonL, pylonR, crossBar, laserBar, laserBeam);
    g.userData.laserBar = laserBar;
    g.userData.laserBeam = laserBeam;
    g.userData.laserPhase = (x * 0.3 + z * 0.7);
    scene.add(g);
    return g;
  }

  // COLOUR-CODED GATE MACHINE: Intake trim matches input block(s), Output chute & cap match output block!
  function createGateMachineModel(x, z, inAColor, outColor, isDual, inBColor = null) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const bodyW = isDual ? 3.2 : 2.3;
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, 1.24, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.35 })
    );
    chassis.position.y = 0.62; chassis.castShadow = true; chassis.receiveShadow = true;
    g.add(chassis);

    // Input intake hopper trim(s) — color-coded to accepted input!
    if (isDual) {
      const hopA = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.36, 0.46),
        new THREE.MeshStandardMaterial({ color: inAColor, emissive: inAColor, emissiveIntensity: 0.4 })
      );
      hopA.position.set(-0.9, 0.45, 1.15);
      const hopB = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.36, 0.46),
        new THREE.MeshStandardMaterial({ color: inBColor || inAColor, emissive: inBColor || inAColor, emissiveIntensity: 0.4 })
      );
      hopB.position.set(0.9, 0.45, 1.15);
      g.add(hopA, hopB);
    } else {
      const hopIn = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.42, 1.35),
        new THREE.MeshStandardMaterial({ color: inAColor, emissive: inAColor, emissiveIntensity: 0.45 })
      );
      hopIn.position.set(-bodyW / 2 - 0.14, 0.5, 0);
      g.add(hopIn);
    }

    // Output chute — color-coded to output block!
    const chuteOut = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.46, 1.35),
      new THREE.MeshStandardMaterial({ color: outColor, emissive: outColor, emissiveIntensity: 0.5 })
    );
    chuteOut.position.set(bodyW / 2 + 0.16, 0.52, 0);
    g.add(chuteOut);

    // Top output glowing cap + piston
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(isDual ? 2.5 : 1.75, 0.34, 1.55),
      new THREE.MeshStandardMaterial({ color: outColor, emissive: outColor, emissiveIntensity: 0.42, roughness: 0.24 })
    );
    cap.position.y = 1.4; cap.castShadow = true;
    g.add(cap);

    const piston = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.68, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.4 })
    );
    piston.position.y = 1.82; piston.castShadow = true;
    g.add(piston);

    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, piston, glowMats: [cap.material, chuteOut.material], popTime: 0 };
  }

  function createBarrelShifterModel(x, z, inColor, outColor) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.52, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 })
    );
    base.position.y = 0.26; base.castShadow = true; base.receiveShadow = true;
    g.add(base);

    const inCollar = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.44, 1.5),
      new THREE.MeshStandardMaterial({ color: inColor, emissive: inColor, emissiveIntensity: 0.45 })
    );
    inCollar.position.set(-1.42, 0.48, 0);
    const outCollar = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.44, 1.5),
      new THREE.MeshStandardMaterial({ color: outColor, emissive: outColor, emissiveIntensity: 0.5 })
    );
    outCollar.position.set(1.42, 0.48, 0);
    g.add(inCollar, outCollar);

    const drum = new THREE.Group();
    drum.position.set(0, 1.18, 0);
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: outColor, roughness: 0.25, metalness: 0.38 })
    );
    cyl.rotation.z = Math.PI / 2; cyl.castShadow = true;
    drum.add(cyl);
    const ribMatA = new THREE.MeshStandardMaterial({ color: inColor, emissive: inColor, emissiveIntensity: 0.55 });
    const ribMatB = new THREE.MeshStandardMaterial({ color: outColor, emissive: outColor, emissiveIntensity: 0.65 });
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 0.16), i % 2 === 0 ? ribMatA : ribMatB);
      const a = (i / 4) * Math.PI * 2;
      rib.position.set(0, Math.cos(a) * 0.72, Math.sin(a) * 0.72);
      drum.add(rib);
    }
    g.add(drum);
    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, drum, glowMats: [outCollar.material, inCollar.material], popTime: 0 };
  }

  function createCatapultModel(x, z, inColor, outColor) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.32, 0.52, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 })
    );
    base.position.y = 0.26; base.castShadow = true; base.receiveShadow = true;
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.22, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: inColor, emissive: inColor, emissiveIntensity: 0.45 })
    );
    rim.position.y = 0.52;
    g.add(base, rim);

    const pivot = new THREE.Group();
    pivot.position.set(0, 0.56, 0);
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 1.65, 0.26),
      new THREE.MeshStandardMaterial({ color: inColor, roughness: 0.3 })
    );
    arm.position.set(0, 0.82, 0); arm.castShadow = true;
    const cup = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.35, 0.95),
      new THREE.MeshStandardMaterial({ color: outColor, emissive: outColor, emissiveIntensity: 0.5 })
    );
    cup.position.set(0, 1.65, 0); cup.castShadow = true;
    pivot.add(arm, cup);
    pivot.rotation.x = -0.55;
    g.add(pivot);

    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, armPivot: pivot, kick: 0, popTime: 0 };
  }

  function createMuxModel(x, z, inAColor, inBColor, outColor) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.85, 1.5, 4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.35 })
    );
    body.rotation.y = Math.PI / 4;
    body.position.y = 0.75; body.castShadow = true; body.receiveShadow = true;
    g.add(body);

    const outChute = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.45, 1.25),
      new THREE.MeshStandardMaterial({ color: outColor, emissive: outColor, emissiveIntensity: 0.55 })
    );
    outChute.position.set(1.55, 0.55, 0);
    g.add(outChute);

    const rail0 = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.24, 1.5),
      new THREE.MeshStandardMaterial({ color: inAColor, emissive: inAColor, emissiveIntensity: 0.9 })
    );
    rail0.position.set(-0.75, 1.56, 0.2);
    const rail1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.24, 1.5),
      new THREE.MeshStandardMaterial({ color: inBColor, emissive: inBColor, emissiveIntensity: 0.15 })
    );
    rail1.position.set(0.75, 1.56, 0.2);
    g.add(rail0, rail1);

    const selPivot = new THREE.Group();
    selPivot.position.set(0, 1.72, 0);
    const needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 1.45),
      new THREE.MeshStandardMaterial({ color: outColor, emissive: outColor, emissiveIntensity: 0.8 })
    );
    needle.position.z = 0.35;
    selPivot.add(needle);
    selPivot.rotation.y = -0.45;
    g.add(selPivot);

    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, selPivot, rail0, rail1, inAColor, inBColor, glowMats: [outChute.material, needle.material], popTime: 0 };
  }

  function createSimdMuxModel(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 1.25, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.32, metalness: 0.4 })
    );
    deck.position.y = 0.62; deck.castShadow = true; deck.receiveShadow = true;
    g.add(deck);

    const lanePistons = [];
    const laneColors = [0x38bdf8, 0xf472b6, 0xfacc15, 0x34d399];
    for (let i = 0; i < 4; i++) {
      const lx = -2.25 + i * 1.5;
      const chute = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.28, 3.8),
        new THREE.MeshStandardMaterial({ color: laneColors[i], emissive: laneColors[i], emissiveIntensity: 0.55 })
      );
      chute.position.set(lx, 1.32, 0.15);
      g.add(chute);

      const pist = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.32, 0.85, 14),
        new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.22, metalness: 0.5 })
      );
      pist.position.set(lx, 1.95, 0); pist.castShadow = true;
      g.add(pist);
      lanePistons.push(pist);
    }

    const archMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xbe123c, emissiveIntensity: 0.4, metalness: 0.6 });
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.45), archMat);
    pL.position.set(-3.2, 1.6, -1.1);
    const pR = pL.clone(); pR.position.x = 3.2;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.55, 0.6), archMat);
    beam.position.set(0, 3.2, -1.1);
    g.add(pL, pR, beam);

    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, lanePistons, glowMats: [archMat], popTime: 0 };
  }

  function createTransportVehicle(vType) {
    const v = new THREE.Group();
    const cargoBay = new THREE.Group();
    v.add(cargoBay);
    const rotors = [];
    const props = [];
    const radars = [];
    let escortHeli = null;

    const steel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.58 });
    const slate = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.38, metalness: 0.52 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.52, metalness: 0.38 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85, metalness: 0.1 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.88 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28, metalness: 0.22 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.26, metalness: 0.32 });
    const orange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.28, metalness: 0.35 });
    const crimson = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.3, metalness: 0.42 });
    const hullNavy = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.34, metalness: 0.46 });
    const olive = new THREE.MeshStandardMaterial({ color: 0x3f4f44, roughness: 0.38, metalness: 0.42 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.78, metalness: 0.08 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.65, roughness: 0.1, metalness: 0.75 });
    const headLight = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.6 });
    const tailLight = new THREE.MeshStandardMaterial({ color: 0xf87171, emissive: 0xef4444, emissiveIntensity: 1.4 });
    const navGreen = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 1.5 });
    const beacon = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.4 });
    const rotorBlur = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
    const wakeMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });

    function addWheel(parent, wx, wy, wz, rad, thick) {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, thick, 14), tireMat);
      tire.rotation.x = Math.PI / 2; tire.castShadow = true;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.56, rad * 0.56, thick + 0.03, 10), chrome);
      rim.rotation.x = Math.PI / 2;
      wg.add(tire, rim);
      parent.add(wg);
    }

    let bayBase = new THREE.Vector3(0, 0.75, 0);
    let cols = 2, rows = 2, slotStep = 0.72;
    let isWater = false, isAir = false, baseY = 0;

    if (vType === 'van') {
      // LVL 1: Detailed Industrial Utility Pickup
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 1.85), dark);
      chassis.position.set(0.25, 0.42, 0);
      const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.16, 1.82), wood);
      bedFloor.position.set(-0.65, 0.62, 0); bedFloor.receiveShadow = true;
      const bedWallL = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.42, 0.12), yellow); bedWallL.position.set(-0.65, 0.85, 0.88);
      const bedWallR = bedWallL.clone(); bedWallR.position.z = -0.88;
      const tailgate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 1.85), yellow); tailgate.position.set(-1.98, 0.85, 0);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.12, 1.8), yellow);
      cab.position.set(1.4, 1.06, 0); cab.castShadow = true;
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.68, 1.76), yellow);
      hood.position.set(2.38, 0.84, 0); hood.castShadow = true;
      const wind = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 1.56), glass);
      wind.position.set(2.08, 1.24, 0); wind.rotation.z = 0.22;
      const grille = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 1.22), chrome);
      grille.position.set(2.86, 0.82, 0);
      const bumperF = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 1.92), chrome); bumperF.position.set(2.88, 0.5, 0);
      const bumperR = bumperF.clone(); bumperR.position.x = -2.06;
      const lightL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.24), headLight); lightL.position.set(2.86, 0.86, 0.66);
      const lightR = lightL.clone(); lightR.position.z = -0.66;
      const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.22), tailLight); tailL.position.set(-2.04, 0.82, 0.72);
      const tailR = tailL.clone(); tailR.position.z = -0.72;
      const roofBeacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.18, 10), beacon);
      roofBeacon.position.set(1.4, 1.7, 0);
      v.add(chassis, bedFloor, bedWallL, bedWallR, tailgate, cab, hood, wind, grille, bumperF, bumperR, lightL, lightR, tailL, tailR, roofBeacon);
      addWheel(v, -1.15, 0.38, 0.94, 0.38, 0.28); addWheel(v, -1.15, 0.38, -0.94, 0.38, 0.28);
      addWheel(v, 1.95, 0.38, 0.94, 0.38, 0.28); addWheel(v, 1.95, 0.38, -0.94, 0.38, 0.28);
      bayBase.set(-0.65, 0.92, 0);
    } else if (vType === 'truck') {
      // LVL 2: Heavy Long-Nose Flatbed Semi-Truck
      const frame = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.26, 2.2), dark);
      frame.position.set(0.1, 0.56, 0);
      const trailerDeck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 2.46), wood);
      trailerDeck.position.set(-1.1, 0.82, 0); trailerDeck.receiveShadow = true;
      const railL = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.16, 0.12), yellow); railL.position.set(-1.1, 0.86, 1.24);
      const railR = railL.clone(); railR.position.z = -1.24;
      const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 2.38), steel); headboard.position.set(1.46, 1.45, 0);
      const sleeper = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.85, 2.28), orange); sleeper.position.set(2.55, 1.58, 0); sleeper.castShadow = true;
      const nose = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.05, 1.95), orange); nose.position.set(3.92, 1.18, 0); nose.castShadow = true;
      const wind = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 1.96), glass); wind.position.set(3.42, 1.88, 0); wind.rotation.z = 0.12;
      const grille = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 1.3), chrome); grille.position.set(4.6, 1.18, 0);
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 2.36), chrome); bumper.position.set(4.64, 0.64, 0);
      const stackL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 10), chrome); stackL.position.set(1.75, 2.15, 1.12);
      const stackR = stackL.clone(); stackR.position.z = -1.12;
      const tankL = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.25, 12), chrome); tankL.rotation.z = Math.PI / 2; tankL.position.set(2.45, 0.66, 1.12);
      const tankR = tankL.clone(); tankR.position.z = -1.12;
      const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.28), headLight); hlL.position.set(4.6, 0.96, 0.78);
      const hlR = hlL.clone(); hlR.position.z = -0.78;
      const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.32), tailLight); tlL.position.set(-3.72, 0.76, 0.96);
      const tlR = tlL.clone(); tlR.position.z = -0.96;
      const roofBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 1.2), beacon); roofBar.position.set(2.7, 2.58, 0);
      v.add(frame, trailerDeck, railL, railR, headboard, sleeper, nose, wind, grille, bumper, stackL, stackR, tankL, tankR, hlL, hlR, tlL, tlR, roofBar);
      [-2.9, -1.9, 1.95, 3.85].forEach((wx) => {
        addWheel(v, wx, 0.44, 1.18, 0.44, 0.34);
        addWheel(v, wx, 0.44, -1.18, 0.44, 0.34);
      });
      bayBase.set(-1.1, 1.12, 0); cols = 3; rows = 2; slotStep = 0.88;
    } else if (vType === 'barge') {
      // LVL 3: Coastal Tug-Barge with Fenders, Coaming, Wheelhouse & Wake Foam
      isWater = true; baseY = -1.1;
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 4.6), wakeMat);
      wake.rotation.x = -Math.PI / 2; wake.position.set(-0.4, 0.08, 0);
      const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.65, 3.8), crimson);
      lowerHull.position.set(0, 0.36, 0);
      const upperHull = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.82, 3.88), hullNavy);
      upperHull.position.set(0, 1.05, 0); upperHull.castShadow = true;
      const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 2.0, 2.0, 4), hullNavy);
      bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.position.set(4.85, 0.96, 0);
      const wl = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.14, 3.96), white); wl.position.set(0, 0.68, 0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.18, 3.35), steel); deck.position.set(-0.15, 1.48, 0);
      const coamF = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.46, 0.16), yellow); coamF.position.set(-1.15, 1.72, 1.48);
      const coamB = coamF.clone(); coamB.position.z = -1.48;
      // Rubber tire fenders along hull
      for (let fx = -2.8; fx <= 2.8; fx += 1.4) {
        const f1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 10), tireMat);
        f1.rotation.x = Math.PI / 2; f1.position.set(fx, 1.05, 1.98);
        const f2 = f1.clone(); f2.position.z = -1.98;
        v.add(f1, f2);
      }
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.95, 2.65), white); cabin.position.set(2.75, 2.32, 0); cabin.castShadow = true;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.16, 2.85), orange); roof.position.set(2.75, 3.34, 0);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.58, 2.2), glass); win.position.set(1.74, 2.7, 0);
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 1.25, 12), orange); funnel.position.set(3.2, 3.9, 0);
      const fCap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.22, 12), dark); fCap.position.set(3.2, 4.5, 0);
      const portL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), tailLight); portL.position.set(2.7, 3.45, 1.42);
      const stbdL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), navGreen); stbdL.position.set(2.7, 3.45, -1.42);
      v.add(wake, lowerHull, upperHull, bow, wl, deck, coamF, coamB, cabin, roof, win, funnel, fCap, portL, stbdL);
      bayBase.set(-1.15, 1.72, 0); cols = 3; rows = 2; slotStep = 1.02;
    } else if (vType === 'ship') {
      // LVL 4: Industrial Ocean Freighter with Deck Crane, Radar Mast & Stepped Bridge
      isWater = true; baseY = -1.15;
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 5.4), wakeMat);
      wake.rotation.x = -Math.PI / 2; wake.position.set(-0.2, 0.08, 0);
      const keel = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.85, 4.5), crimson); keel.position.set(0, 0.45, 0);
      const hull = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.15, 4.6), hullNavy); hull.position.set(0, 1.38, 0); hull.castShadow = true;
      const wl = new THREE.Mesh(new THREE.BoxGeometry(10.9, 0.16, 4.68), white); wl.position.set(0, 0.88, 0);
      const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 2.35, 3.0, 4), hullNavy);
      bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.position.set(6.8, 1.25, 0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.2, 4.05), steel); deck.position.set(-0.1, 1.98, 0);
      const holdRimL = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.45, 0.18), yellow); holdRimL.position.set(1.0, 2.2, 1.72);
      const holdRimR = holdRimL.clone(); holdRimR.position.z = -1.72;
      const super1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 3.7), white); super1.position.set(-3.75, 2.85, 0); super1.castShadow = true;
      const super2 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.35, 3.2), white); super2.position.set(-3.85, 4.35, 0); super2.castShadow = true;
      const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.54, 2.85), glass); bridgeWin.position.set(-2.82, 4.55, 0);
      const funnel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.45, 1.1), orange); funnel.position.set(-4.75, 4.95, 0);
      const radar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 1.6), chrome); radar.position.set(-3.85, 5.45, 0);
      radars.push(radar);
      // Articulated yellow cargo crane
      const cPed = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 2.6, 10), yellow); cPed.position.set(4.5, 3.1, -1.45);
      const cCab = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.8), yellow); cCab.position.set(4.5, 4.45, -1.45);
      const cBoom = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 0.26), yellow); cBoom.position.set(2.8, 5.2, -1.45); cBoom.rotation.z = 0.28;
      const cCable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), chrome); cCable.position.set(0.9, 4.6, -1.45);
      v.add(wake, keel, hull, wl, bow, deck, holdRimL, holdRimR, super1, super2, bridgeWin, funnel, radar, cPed, cCab, cBoom, cCable);
      bayBase.set(0.9, 2.22, 0); cols = 4; rows = 2; slotStep = 1.08;
    } else if (vType === 'heli') {
      // LVL 5: Twin-Rotor Heavy-Lift Cargo Helicopter (Chinook-style with Sponsons & Rotor Blur!)
      isAir = true; baseY = 0.42;
      const fuse = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.72, 2.38), olive); fuse.position.set(0, 1.32, 0); fuse.castShadow = true;
      const spine = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.46, 1.35), slate); spine.position.set(-0.2, 2.3, 0);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(1.22, 14, 12), olive); nose.scale.set(1.28, 0.78, 0.98); nose.position.set(3.65, 1.24, 0);
      const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.76, 1.98), glass); cockpit.position.set(3.52, 1.48, 0); cockpit.rotation.z = -0.18;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(7.28, 0.26, 2.44), yellow); stripe.position.set(0, 1.2, 0);
      // Side fuel sponsons + landing gear wheels
      const sponL = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.56, 0.48), slate); sponL.position.set(0.1, 0.78, 1.36);
      const sponR = sponL.clone(); sponR.position.z = -1.36;
      // Twin rear turbine nacelles
      const engL = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 2.1, 10), dark); engL.rotation.z = Math.PI / 2; engL.position.set(-2.3, 2.25, 1.25);
      const engR = engL.clone(); engR.position.z = -1.25;
      // Lowered rear cargo ramp
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 1.9), steel); ramp.position.set(-4.35, 0.56, 0); ramp.rotation.z = 0.26;
      const rampStripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 1.92), yellow); rampStripe.position.set(-5.15, 0.36, 0);
      const searchL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), headLight); searchL.position.set(4.6, 0.92, 0);
      const navL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), tailLight); navL.position.set(0.6, 0.95, 1.68);
      const navR = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), navGreen); navR.position.set(0.6, 0.95, -1.68);
      v.add(fuse, spine, nose, cockpit, stripe, sponL, sponR, engL, engR, ramp, rampStripe, searchL, navL, navR);
      addWheel(v, -2.1, 0.32, 1.3, 0.32, 0.22); addWheel(v, -2.1, 0.32, -1.3, 0.32, 0.22);
      addWheel(v, 2.1, 0.32, 1.3, 0.32, 0.22); addWheel(v, 2.1, 0.32, -1.3, 0.32, 0.22);
      // Twin 3-blade rotor masts + translucent blur discs
      const bladeGeo = new THREE.BoxGeometry(6.4, 0.06, 0.24);
      const discGeo = new THREE.CircleGeometry(3.2, 24);
      [-2.6, 2.6].forEach((rx) => {
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.56, 1.05, 12), dark);
        pylon.position.set(rx, 2.62, 0); v.add(pylon);
        const hub = new THREE.Group(); hub.position.set(rx, 3.18, 0);
        for (let b = 0; b < 3; b++) {
          const bl = new THREE.Mesh(bladeGeo, dark); bl.rotation.y = (b * Math.PI) / 3;
          hub.add(bl);
        }
        const blur = new THREE.Mesh(discGeo, rotorBlur); blur.rotation.x = -Math.PI / 2; blur.position.y = -0.02;
        hub.add(blur);
        v.add(hub); rotors.push(hub);
      });
      bayBase.set(-0.6, 2.48, 0); cols = 3; rows = 2; slotStep = 1.08;
    } else if (vType === 'cargoShip') {
      // LVL 6: Panamax Container Ship with 4-Tier Bridge, Lifeboats & Lashing Bridges
      isWater = true; baseY = -1.2;
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 6.6), wakeMat);
      wake.rotation.x = -Math.PI / 2; wake.position.set(-0.2, 0.08, 0);
      const keel = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.95, 5.5), crimson); keel.position.set(0, 0.48, 0);
      const hull = new THREE.Mesh(new THREE.BoxGeometry(14.4, 1.45, 5.65), hullNavy); hull.position.set(0, 1.62, 0); hull.castShadow = true;
      const wl = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.18, 5.74), white); wl.position.set(0, 0.98, 0);
      const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 2.85, 3.8, 4), hullNavy);
      bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.position.set(8.8, 1.48, 0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.24, 5.05), steel); deck.position.set(-0.1, 2.38, 0);
      // 4-tier white accommodation superstructure
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.2, 4.6), white); t1.position.set(-5.1, 3.45, 0); t1.castShadow = true;
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 4.1), white); t2.position.set(-5.1, 5.35, 0); t2.castShadow = true;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 6.8), white); wing.position.set(-4.65, 6.1, 0);
      const bWin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 6.0), glass); bWin.position.set(-4.05, 6.1, 0);
      const funnel = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.85, 1.45), orange); funnel.position.set(-6.1, 6.9, 0);
      const fTop = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.35, 1.5), dark); fTop.position.set(-6.1, 7.85, 0);
      const lbL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 0.45), orange); lbL.position.set(-5.1, 4.35, 2.45);
      const lbR = lbL.clone(); lbR.position.z = -2.45;
      const radar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 2.1), chrome); radar.position.set(-4.8, 6.85, 0);
      radars.push(radar);
      v.add(wake, keel, hull, wl, bow, deck, t1, t2, wing, bWin, funnel, fTop, lbL, lbR, radar);
      bayBase.set(1.5, 2.7, 0); cols = 4; rows = 2; slotStep = 1.28;
    } else if (vType === 'plane') {
      // LVL 7: 4-Engine Heavy Cargo Transport Plane (C-130 / Antonov style with Swept Wings & Prop Blur!)
      isAir = true; baseY = 0.32;
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.42, 11.4, 16), white);
      fuse.rotation.z = Math.PI / 2; fuse.position.set(0, 1.78, 0); fuse.castShadow = true;
      const nose = new THREE.Mesh(new THREE.SphereGeometry(1.32, 14, 12), white);
      nose.scale.set(1.42, 0.92, 0.96); nose.position.set(5.7, 1.66, 0);
      const radome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), dark);
      radome.position.set(7.15, 1.56, 0);
      const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.68, 1.68), glass);
      cockpit.position.set(5.45, 2.32, 0); cockpit.rotation.z = -0.22;
      const belly = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.52, 2.55), slate); belly.position.set(0.2, 1.05, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.28, 2.88), orange); stripe.position.set(0.3, 1.75, 0);
      // High-mounted wings + winglets
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.26, 15.2), white); wing.position.set(0.7, 2.88, 0); wing.castShadow = true;
      const leadEdge = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 15.2), slate); leadEdge.position.set(2.05, 2.88, 0);
      const wlL = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.25, 0.16), orange); wlL.position.set(0.3, 3.45, 7.6); wlL.rotation.x = 0.18;
      const wlR = wlL.clone(); wlR.position.z = -7.6; wlR.rotation.x = -0.18;
      // Swept T-Tail + rear ramp
      const tailFin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.7, 0.28), orange); tailFin.position.set(-5.0, 3.95, 0);
      const tailPlane = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 5.8), white); tailPlane.position.set(-5.25, 5.6, 0);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 2.0), steel); ramp.position.set(-6.1, 0.72, 0); ramp.rotation.z = 0.24;
      v.add(fuse, nose, radome, cockpit, belly, stripe, wing, leadEdge, wlL, wlR, tailFin, tailPlane, ramp);
      // Landing gear bogies
      addWheel(v, 4.4, 0.36, 0, 0.36, 0.34);
      addWheel(v, -0.3, 0.42, 1.55, 0.42, 0.32); addWheel(v, -0.3, 0.42, -1.55, 0.42, 0.32);
      addWheel(v, 0.8, 0.42, 1.55, 0.42, 0.32); addWheel(v, 0.8, 0.42, -1.55, 0.42, 0.32);
      // 4 turboprop engines with spinners + prop blur discs
      const propDiscGeo = new THREE.CircleGeometry(1.05, 18);
      [-5.2, -2.7, 2.7, 5.2].forEach((ez) => {
        const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 2.15, 12), slate);
        nac.rotation.z = Math.PI / 2; nac.position.set(1.55, 2.6, ez); v.add(nac);
        const spin = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.46, 10), chrome);
        spin.rotation.z = -Math.PI / 2; spin.position.set(2.75, 2.6, ez); v.add(spin);
        const pHub = new THREE.Group(); pHub.position.set(2.68, 2.6, ez);
        const pb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.0, 0.18), dark);
        const pb2 = pb.clone(); pb2.rotation.x = Math.PI / 2;
        const pBlur = new THREE.Mesh(propDiscGeo, rotorBlur); pBlur.rotation.y = Math.PI / 2;
        pHub.add(pb, pb2, pBlur); v.add(pHub); props.push(pHub);
      });
      const stL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), tailLight); stL.position.set(0.7, 2.95, 7.65);
      const stR = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), navGreen); stR.position.set(0.7, 2.95, -7.65);
      v.add(stL, stR);
      bayBase.set(-1.5, 2.0, 0); cols = 4; rows = 2; slotStep = 1.25;
    } else {
      // LVL 8: Mega Industrial Super-Carrier (+ Twin Gantry Cranes, Rotating Radar & Hovering Escort Heli!)
      isWater = true; baseY = -1.25;
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(23.0, 8.0), wakeMat);
      wake.rotation.x = -Math.PI / 2; wake.position.set(-0.2, 0.08, 0);
      const keel = new THREE.Mesh(new THREE.BoxGeometry(18.0, 1.05, 6.7), crimson); keel.position.set(0, 0.52, 0);
      const hull = new THREE.Mesh(new THREE.BoxGeometry(18.2, 1.72, 6.85), dark); hull.position.set(0, 1.85, 0); hull.castShadow = true;
      const goldBand = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.42, 6.96), yellow); goldBand.position.set(0, 2.52, 0);
      const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 3.45, 4.6, 4), dark);
      bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.position.set(11.1, 1.65, 0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.28, 6.2), steel); deck.position.set(-0.15, 2.82, 0);
      // Foredeck yellow helipad circle
      const hRing = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.55, 20), yellow);
      hRing.rotation.x = -Math.PI / 2; hRing.position.set(7.6, 2.98, 0);
      // Towering crimson & white twin-tier bridge island
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.8, 5.4), crimson); t1.position.set(-6.6, 4.2, 0); t1.castShadow = true;
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 4.8), white); t2.position.set(-6.5, 6.6, 0); t2.castShadow = true;
      const bridgeTop = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.95, 7.8), white); bridgeTop.position.set(-6.0, 7.65, 0);
      const bWin = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.62, 6.9), glass); bWin.position.set(-5.12, 7.65, 0);
      const radar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 2.8), chrome); radar.position.set(-6.2, 8.55, 0);
      radars.push(radar);
      // Twin deck gantry cranes
      [-0.8, 4.2].forEach((cx) => {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 4.6, 10), yellow); mast.position.set(cx, 5.0, -2.5);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.3, 0.3), yellow); boom.position.set(cx - 1.6, 6.7, -2.5); boom.rotation.z = 0.26;
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), headLight); lamp.position.set(cx - 3.6, 7.1, -2.5);
        v.add(mast, boom, lamp);
      });
      // Hovering mini escort helicopter above the foredeck!
      const eh = new THREE.Group();
      eh.position.set(7.6, 6.2, 0);
      const ehBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.78, 1.05), yellow);
      const ehGlass = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 0.85), glass); ehGlass.position.set(1.1, 0.1, 0);
      const ehTail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.22), dark); ehTail.position.set(-1.9, 0.15, 0);
      const ehHub = new THREE.Group(); ehHub.position.set(0, 0.56, 0);
      const ehBl = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.05, 0.16), dark);
      const ehBl2 = ehBl.clone(); ehBl2.rotation.y = Math.PI / 2;
      const ehBlur = new THREE.Mesh(new THREE.CircleGeometry(1.6, 18), rotorBlur); ehBlur.rotation.x = -Math.PI / 2;
      ehHub.add(ehBl, ehBl2, ehBlur);
      eh.add(ehBody, ehGlass, ehTail, ehHub);
      v.add(eh);
      rotors.push(ehHub);
      escortHeli = eh;

      v.add(wake, keel, hull, goldBand, bow, deck, hRing, t1, t2, bridgeTop, bWin, radar);
      bayBase.set(1.5, 3.22, 0); cols = 4; rows = 2; slotStep = 1.48;
    }

    return { group: v, cargoBay, rotors, props, radars, escortHeli, bayBase, cols, rows, slotStep, isWater, isAir, baseY, vType };
  }

  function createShipDockModel(x, z, vehicleType = 'van') {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.32, 2.8),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45 })
    );
    deck.position.y = 0.16; deck.receiveShadow = true; deck.castShadow = true;
    g.add(deck);
    const archMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.3 });
    const archL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.95, 0.28), archMat);
    archL.position.set(-1.55, 1.12, -1.05); archL.castShadow = true;
    const archR = archL.clone(); archR.position.x = 1.55;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.32, 0.4), archMat);
    bar.position.set(0, 2.08, -1.05); bar.castShadow = true;
    g.add(archL, archR, bar);

    // Apron / Helipad / Runway pad extension for air & road vehicles
    if (vehicleType === 'heli' || vehicleType === 'plane') {
      const padW = vehicleType === 'plane' ? 18.0 : 10.0;
      const padD = vehicleType === 'plane' ? 12.0 : 8.2;
      const apron = new THREE.Mesh(
        new THREE.BoxGeometry(padW, 0.9, padD),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
      );
      apron.position.set(0, -0.45, vehicleType === 'plane' ? 6.6 : 5.0);
      apron.receiveShadow = true;
      g.add(apron);

      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.45 });
      if (vehicleType === 'heli') {
        // Glowing yellow H helipad circle
        const hRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.95, 28), stripeMat);
        hRing.rotation.x = -Math.PI / 2; hRing.position.set(0, 0.03, 5.0);
        const hL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.04, 2.5), stripeMat); hL.position.set(-0.9, 0.03, 5.0);
        const hR = hL.clone(); hR.position.x = 0.9;
        const hMid = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.35), stripeMat); hMid.position.set(0, 0.03, 5.0);
        g.add(hRing, hL, hR, hMid);
      } else {
        // Illuminated runway centerline dashes
        for (let rx = -7.2; rx <= 7.2; rx += 2.4) {
          const dash = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.28), stripeMat);
          dash.position.set(rx, 0.03, 6.6);
          g.add(dash);
        }
      }
    }

    const veh = createTransportVehicle(vehicleType);
    const zOff = vehicleType === 'van' ? 2.5
      : vehicleType === 'truck' ? 2.9
      : vehicleType === 'barge' ? 4.8
      : vehicleType === 'ship' ? 5.6
      : vehicleType === 'heli' ? 5.0
      : vehicleType === 'cargoShip' ? 6.2
      : vehicleType === 'plane' ? 6.4
      : 7.4;
    veh.homePos = new THREE.Vector3(0, veh.baseY, zOff);
    veh.group.position.copy(veh.homePos);
    veh.state = 'docked'; // 'docked' | 'departing' | 'arriving'
    veh.animT = 0;
    veh.cargoMeshes = [];
    g.add(veh.group);

    scene.add(g);
    return { group: g, archMat, vehicle: veh };
  }

  /* =========================================================================
     ANIMATED 3D CONVEYOR BELTS & OVERHEAD MAG-RAIL GANTRY CRANES
     ========================================================================= */
  function addConveyorBelt(cfg) {
    const isl = ISLANDS[cfg.islandId];
    const p1 = new THREE.Vector3(isl.cx + cfg.x1, 0.18, isl.cz + cfg.z1);
    const p2 = new THREE.Vector3(isl.cx + cfg.x2, 0.18, isl.cz + cfg.z2);
    const dx = p2.x - p1.x, dz = p2.z - p1.z;
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);

    const g = new THREE.Group();
    g.position.set((p1.x + p2.x) / 2, 0.14, (p1.z + p2.z) / 2);
    g.rotation.y = ang;

    const beltTex = makeBeltTexture(hexStr(cfg.colorHex));
    beltTex.repeat.set(1, Math.max(2, Math.round(len * 0.9)));
    const beltMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.18, len),
      new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.55 })
    );
    beltMesh.receiveShadow = true;
    g.add(beltMesh);

    const railMat = new THREE.MeshStandardMaterial({ color: cfg.colorHex, emissive: cfg.colorHex, emissiveIntensity: 0.35, roughness: 0.35 });
    const rL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, len + 0.1), railMat); rL.position.set(-0.56, 0.06, 0);
    const rR = rL.clone(); rR.position.x = 0.56;
    g.add(rL, rR);

    g.visible = false;
    scene.add(g);

    const conv = {
      id: cfg.id, islandId: cfg.islandId, active: false,
      start: p1, end: p2, len, group: g, beltTex,
      srcType: cfg.srcType, srcId: cfg.srcId, srcIndex: cfg.srcIndex || 0,
      dstType: cfg.dstType, dstId: cfg.dstId, dstSlot: cfg.dstSlot || 'auto',
      filterKinds: cfg.filterKinds || null,
      items: [], timer: 0, interval: cfg.interval || 1.25, speed: cfg.speed || 3.4,
    };
    conveyors.push(conv);

    addPad({
      id: cfg.id, islandId: cfg.islandId, title: cfg.padTitle || 'BUILD CONVEYOR BELT',
      x: (p1.x + p2.x) / 2, z: (p1.z + p2.z) / 2,
      radius: 1.4, cost: cfg.cost, visible: cfg.visible,
      ringColor: cfg.colorHex,
      onUnlock: () => {
        conv.active = true;
        conv.group.visible = true;
        spawnFloatText(new THREE.Vector3((p1.x + p2.x) / 2, 2.2, (p1.z + p2.z) / 2), 'CONVEYOR ONLINE!', hexStr(cfg.colorHex));
        updateGoal();
      },
    });
    return conv;
  }

  function addGantryCrane(cfg) {
    const isl = ISLANDS[cfg.islandId];
    const x1 = isl.cx + cfg.x1, x2 = isl.cx + cfg.x2, cz = isl.cz + cfg.z;
    const span = Math.abs(x2 - x1) + 4;
    const midX = (x1 + x2) / 2;

    const g = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.6 });
    const railMat = new THREE.MeshStandardMaterial({ color: cfg.colorHex, emissive: cfg.colorHex, emissiveIntensity: 0.5 });

    // 4 Support Pillars + Overhead Mag-Rail Beam
    [midX - span / 2, midX + span / 2].forEach((px) => {
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.2, 0.4), steelMat);
      p1.position.set(px, 2.6, cz - 1.2); p1.castShadow = true;
      const p2 = p1.clone(); p2.position.z = cz + 1.2;
      g.add(p1, p2);
    });
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.35, 0.3), railMat);
    beam1.position.set(midX, 5.2, cz - 1.2);
    const beam2 = beam1.clone(); beam2.position.z = cz + 1.2;
    g.add(beam1, beam2);

    // Gliding Trolley + Magnetic Grapple Head
    const trolley = new THREE.Group();
    trolley.position.set(midX, 5.05, cz);
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 2.8), steelMat);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8), railMat);
    cable.position.y = -1.4;
    const magnet = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, 0.32, 14), railMat);
    magnet.position.y = -2.75;
    trolley.add(carriage, cable, magnet);
    g.add(trolley);

    g.visible = false;
    scene.add(g);

    const crane = {
      id: cfg.id, islandId: cfg.islandId, active: false,
      group: g, trolley, midX, cz,
      srcMachineId: cfg.srcMachineId, dstMachineId: cfg.dstMachineId,
      carrying: null, carryMesh: null, phase: 'idle',
      curX: midX, curZ: cz,
    };
    gantryCranes.push(crane);

    addPad({
      id: cfg.id, islandId: cfg.islandId, title: cfg.padTitle || 'BUILD MAG-RAIL CRANE',
      x: midX, z: cz + 3.0, radius: 1.55, cost: cfg.cost, visible: cfg.visible,
      ringColor: cfg.colorHex,
      onUnlock: () => {
        crane.active = true;
        crane.group.visible = true;
        spawnFloatText(new THREE.Vector3(midX, 3.2, cz), 'MAG-RAIL CRANE ONLINE!', hexStr(cfg.colorHex));
        updateGoal();
      },
    });
    return crane;
  }

  /* =========================================================================
     GLOBAL STATE, PLAYER & MK-IV SIMD MECH SUIT (ON FIELD 8!)
     ========================================================================= */
  const state = {
    curIslandId: 0,
    maxUnlockedIsland: 0,
    overclockBonus: 0,
    cash: 15,
    totalEarned: 0,
    capacity: 6,
    speed: 8.4,
    upgradeLv: 1,
    spawnerLv: 1,
    hasMoved: false,
    discovered: new Set(),
    laydownComplete: false,
    gameCompleted: false,
    bonusComplete: false,
    comboCount: 0,
    comboTimer: 0,
    shipped: {},
    shippingLog: [],
    scrapShipped: 0,
  };

  function currentIsland() { return ISLANDS[state.curIslandId]; }
  function globalMult() { return ISLANDS[state.maxUnlockedIsland].mult + state.overclockBonus; }

  const player = {
    char: createRobot({ bodyColor: 0x3b82f6, trimColor: 0x1d4ed8, eyeColor: 0x38bdf8, antennaColor: 0xfacc15, scale: 1.05 }),
    pos: new THREE.Vector3(-2.4, 0, 3.6),
    rotY: 0, walkCycle: 0, stack: [], footStash: [],
    pickupCooldown: 0, dropCooldown: 0, drainCooldown: 0,
    warnCooldown: 0,
  };
  player.char.root.position.copy(player.pos);

  /* =========================================================================
     LVL 9 COLOSSAL MACHINES: SUPER MEGA TITAN ROBOT, CONTAINER REACH-STACKER,
     MEGA CONTAINER PRESS & FIXED SHIP-TO-SHORE (STS) SEA-CONTAINER CRANE!
     ========================================================================= */
  function createSuperMegaTitan() {
    const m = createMegaSuit();
    // Scale the MK-IV chassis up to colossal 2.75x Jaeger proportions & add twin shoulder floodlights + hazard gantry!
    m.root.scale.setScalar(2.75);
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.72 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.8 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.7 });
    // Overhead industrial roll-frame & twin shoulder container-cradle racks
    [-1.15, 1.15].forEach((sx) => {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, 1.35), darkSteel);
      rack.position.set(sx, 1.15, -0.2);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), beaconMat);
      lamp.position.set(sx, 1.65, 0.35);
      m.torsoGroup.add(rack, lamp);
    });
    const crown = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 0.45), goldMat);
    crown.position.set(0, 1.62, -0.35);
    m.torsoGroup.add(crown);
    return m;
  }

  function createContainerStackerModel() {
    // Hyster 32-ton Sea Container Forklift (H32XM-12 heavy mast + 40ft top-lift spreader)
    const root = new THREE.Group();
    const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.26, metalness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.46, metalness: 0.52 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.68 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.88 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.72, roughness: 0.12 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 1.5 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfef08a, emissiveIntensity: 1.2 });

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(3.6, 28), new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.45 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.04;
    root.add(shadow);

    // Heavy Hyster yellow chassis + black cast-iron rear counterweight
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.45, 4.9), yellow);
    body.position.set(0, 1.48, -0.55); body.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.58, 0.34, 4.5), dark);
    stripe.position.set(0, 1.45, -0.55);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.65, 1.35, 1.55), dark);
    counter.position.set(0, 1.55, -2.95); counter.castShadow = true;
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.3, 10), dark);
    exhaust.position.set(-1.35, 2.95, -2.55);
    // Elevated panoramic operator cab + black FOPS roof guard
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.8, 2.1), dark);
    cab.position.set(0, 3.15, -0.15); cab.castShadow = true;
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.76, 1.15, 1.96), glass);
    cabGlass.position.set(0, 3.25, -0.05);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.18, 2.25), yellow);
    roof.position.set(0, 4.12, -0.15);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.32, 12), beaconMat);
    beacon.position.set(0, 4.38, -0.15);
    // Twin front work headlights
    [-1.2, 1.2].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.16), lampMat);
      hl.position.set(hx, 2.15, 1.88);
      root.add(hl);
    });
    root.add(body, stripe, counter, exhaust, cab, cabGlass, roof, beacon);

    // Heavy dual front drive tires (4 front tires) + chunky rear steer tires
    const frontTireGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.56, 16);
    const frontRimGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.6, 10);
    const rearTireGeo = new THREE.CylinderGeometry(0.84, 0.84, 0.72, 16);
    const rearRimGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.76, 10);
    const wheels = [];
    [
      [-2.18, 0.95, 1.35, true], [-1.52, 0.95, 1.35, true],
      [1.52, 0.95, 1.35, true],  [2.18, 0.95, 1.35, true],
      [-1.72, 0.84, -2.25, false], [1.72, 0.84, -2.25, false],
    ].forEach(([wx, wy, wz, isFront]) => {
      const wg = new THREE.Group(); wg.position.set(wx, wy, wz);
      const t = new THREE.Mesh(isFront ? frontTireGeo : rearTireGeo, dark);
      t.rotation.z = Math.PI / 2; t.castShadow = true;
      const r = new THREE.Mesh(isFront ? frontRimGeo : rearRimGeo, yellow);
      r.rotation.z = Math.PI / 2;
      wg.add(t, r); root.add(wg); wheels.push(wg);
    });

    // Tall vertical twin-rail Hyster 32 duplex mast at front (z = +2.35)
    const mastGroup = new THREE.Group();
    mastGroup.position.set(0, 0, 2.35);
    [-1.15, 1.15].forEach((mx) => {
      const outerRail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 6.2, 0.48), dark);
      outerRail.position.set(mx, 3.3, 0); outerRail.castShadow = true;
      const innerRail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.8, 0.32), steel);
      innerRail.position.set(mx * 0.82, 3.5, 0.14);
      const liftCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.6, 10), dark);
      liftCyl.position.set(mx * 0.58, 2.5, -0.18);
      const liftRam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.2, 10), chrome);
      liftRam.position.set(mx * 0.58, 5.1, -0.18);
      mastGroup.add(outerRail, innerRail, liftCyl, liftRam);
    });
    // Mast cross-braces + tilt cylinders
    [1.1, 3.6, 6.15].forEach((my) => {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.28, 0.34), yellow);
      brace.position.set(0, my, -0.05);
      mastGroup.add(brace);
    });
    [-1.05, 1.05].forEach((tx) => {
      const tilt = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.8, 8), chrome);
      tilt.position.set(tx, 2.1, -0.85); tilt.rotation.x = Math.PI / 2;
      mastGroup.add(tilt);
    });
    root.add(mastGroup);

    // Vertically-lifting carriage + 40ft top-lift spreader with 4 corner twist-locks!
    const carriageGroup = new THREE.Group();
    carriageGroup.position.set(0, 2.1, 2.65);
    const backplate = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.25, 0.36), dark);
    backplate.position.set(0, 0.15, 0); backplate.castShadow = true;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 1.75), yellow);
    armL.position.set(-0.95, 0.55, 0.82); armL.castShadow = true;
    const armR = armL.clone(); armR.position.x = 0.95;
    // Wide 40ft telescopic spreader beam (container hangs cleanly underneath!)
    const spreaderMain = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.34, 1.82), yellow);
    spreaderMain.position.set(0, 0.62, 1.48); spreaderMain.castShadow = true;
    const spreaderSpine = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.18, 0.55), dark);
    spreaderSpine.position.set(0, 0.82, 1.48);
    carriageGroup.add(backplate, armL, armR, spreaderMain, spreaderSpine);
    // 4 descending twist-lock corner grabs
    [[-1.88, 0.76], [1.88, 0.76], [-1.88, -0.76], [1.88, -0.76]].forEach(([gx, gz]) => {
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.28), dark);
      lock.position.set(gx, 0.36, 1.48 + gz);
      carriageGroup.add(lock);
    });
    root.add(carriageGroup);

    root.visible = false;
    scene.add(root);
    return { root, kind: 'stacker', carriageGroup, beacon, wheels, liftY: 2.1 };
  }

  function createMegaContainerPressModel(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const steel = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.65 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.45 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.65, roughness: 0.25 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.7, 5.2), steel);
    base.position.y = 0.35; base.receiveShadow = true; base.castShadow = true;
    g.add(base);
    [[-3.4, 2.8, -2.1], [3.4, 2.8, -2.1], [-3.4, 2.8, 2.1], [3.4, 2.8, 2.1]].forEach(([px, py, pz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.75, 5.2, 0.75), yellow);
      col.position.set(px, py, pz); col.castShadow = true; g.add(col);
    });
    const crown = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.15, 5.6), steel);
    crown.position.y = 5.6; crown.castShadow = true;
    const glowBand = new THREE.Mesh(new THREE.BoxGeometry(8.35, 0.34, 5.75), glowMat);
    glowBand.position.y = 5.6;
    const ram = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.4, 2.6), glowMat);
    ram.position.y = 3.8; ram.castShadow = true;
    g.add(crown, glowBand, ram);
    scene.add(g);
    return { group: g, ram, glowMats: [glowMat], popTime: 0 };
  }

  function createSTSCraneAndULCV(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const blue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.55 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.4 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.6 });
    const crimson = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.34, metalness: 0.45 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28, metalness: 0.25 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.55 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 });

    // 1. Twin steel quay crane rails running along the south quay so the STS gantry travels bay-to-bay!
    [-1.5, 2.5].forEach((rz) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.16, 0.34), steel);
      rail.position.set(0, 0.08, rz);
      g.add(rail);
    });
    // Apron container transfer lane markings under the quay crane
    const apronLane = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.06, 2.4), dark);
    apronLane.position.set(0, 0.03, -2.4);
    g.add(apronLane);

    // Towering 16m Rail-Mounted Ship-to-Shore (STS) Sea-Container Gantry Crane
    const gantryGroup = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(0.75, 13.5, 0.75);
    [[-3.8, 6.75, -1.5], [3.8, 6.75, -1.5], [-3.8, 6.75, 2.5], [3.8, 6.75, 2.5]].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(legGeo, blue); leg.position.set(lx, ly, lz); leg.castShadow = true; gantryGroup.add(leg);
      // Bogie wheel trucks on the quay rails
      const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.65, 1.05), dark);
      bogie.position.set(lx, 0.36, lz); gantryGroup.add(bogie);
    });
    const portalBeam = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.95, 5.2), blue);
    portalBeam.position.set(0, 13.2, 0.5); portalBeam.castShadow = true;
    // Giant horizontal crane boom extending far out over the Ultra-Large Container Ship!
    const boomL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.95, 27.0), yellow); boomL.position.set(-2.2, 13.6, 8.2);
    const boomR = boomL.clone(); boomR.position.x = 2.2;
    const apex = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.85, 1.2), blue); apex.position.set(0, 17.8, 0.5);
    // Suspension stay cables from apex to boom tip
    [-2.2, 2.2].forEach((sx) => {
      const stay = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 18.5, 8), dark);
      stay.position.set(sx, 15.6, 9.5); stay.rotation.x = 1.33; gantryGroup.add(stay);
    });
    gantryGroup.add(portalBeam, boomL, boomR, apex);

    // Animated STS Trolley + Yellow 40ft Spreader Head + Hoist Cables (mounted inside gantryGroup!)
    const trolley = new THREE.Group();
    trolley.position.set(0, 13.0, -2.4);
    const tCar = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.8, 2.6), dark);
    const tCab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 1.6), yellow); tCab.position.set(1.8, -0.9, 0);
    const spreaderGroup = new THREE.Group();
    spreaderGroup.position.set(0, -3.2, 0);
    const spFrame = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.38, 1.85), yellow);
    const spSpine = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 0.45), dark);
    spSpine.position.y = 0.24;
    spreaderGroup.add(spFrame, spSpine);
    [[-1.85, 0.78], [1.85, 0.78], [-1.85, -0.78], [1.85, -0.78]].forEach(([tx, tz]) => {
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.26), dark);
      lock.position.set(tx, -0.22, tz);
      spreaderGroup.add(lock);
    });
    const cableGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6);
    const cables = [];
    [[-1.6, 0.7], [1.6, 0.7], [-1.6, -0.7], [1.6, -0.7]].forEach(([cx, cz]) => {
      const c = new THREE.Mesh(cableGeo, dark); c.position.set(cx, -1.6, cz); trolley.add(c); cables.push(c);
    });
    trolley.add(tCar, tCab, spreaderGroup);
    gantryGroup.add(trolley);
    g.add(gantryGroup);

    // 2. Ultra-Large Container Vessel (ULCV) moored alongside LVL 9 quay wall with commercial bays & lashing bridges!
    const ship = new THREE.Group();
    ship.position.set(0, -1.2, 13.2);
    const keel = new THREE.Mesh(new THREE.BoxGeometry(34.0, 1.4, 11.4), crimson); keel.position.set(0, 0.7, 0);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(34.4, 2.4, 11.6), dark); hull.position.set(0, 2.4, 0); hull.castShadow = true;
    const wl = new THREE.Mesh(new THREE.BoxGeometry(34.6, 0.26, 11.75), white); wl.position.set(0, 1.4, 0);
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 5.8, 7.2, 4), dark);
    bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.position.set(20.6, 2.1, 0);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(32.8, 0.34, 10.8), steel); deck.position.set(-0.2, 3.72, 0);
    // Commercial hatch coamings & cell-guide lashing bridges between the 4 container bays
    const coaming = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.42, 6.2), crimson);
    coaming.position.set(1.5, 4.02, 0);
    ship.add(coaming);
    [-6.9, -2.7, 1.5, 5.7, 9.9].forEach((bx) => {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.2, 5.8), white);
      bridge.position.set(bx, 5.1, 0);
      ship.add(bridge);
    });
    // Towering rear accommodation/bridge island
    const island1 = new THREE.Mesh(new THREE.BoxGeometry(4.6, 5.4, 8.8), white); island1.position.set(-13.2, 6.4, 0); island1.castShadow = true;
    const bridgeW = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.2, 12.0), white); bridgeW.position.set(-12.6, 9.4, 0);
    const bWin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.72, 10.6), glass); bWin.position.set(-11.55, 9.4, 0);
    const funnel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.8, 2.2), crimson); funnel.position.set(-14.8, 10.4, 0);
    const shipCargoBay = new THREE.Group();
    ship.add(keel, hull, wl, bow, deck, island1, bridgeW, bWin, funnel, shipCargoBay);
    g.add(ship);

    scene.add(g);
    return {
      group: g, gantryGroup, trolley, spreaderGroup, cables, ship, shipCargoBay,
      shipHomePos: ship.position.clone(),
      pos: new THREE.Vector3(x, 0, z),
      dropPos: new THREE.Vector3(x, 0, z - 2.4),
      queue: [],
      loadedCount: 0,
      targetQty: 32,
      phase: 'idle', // 'idle' | 'toPickup' | 'lowering' | 'hoisting' | 'toSlot' | 'placing' | 'retractHoist' | 'returnToApron'
      activeMesh: null,
      targetSlot: null,
      gantryX: 0,
      trolleyZ: -2.4,
      spreaderY: -3.2,
      shipDeparted: false,
      shipAnimT: 0,
    };
  }

  const mechIsland = ISLANDS[7];
  const mech = {
    unlocked: false, piloted: false, boarding: false, reboardCooldown: 0,
    char: createMegaSuit(),
    pos: new THREE.Vector3(mechIsland.cx + 9.5, 0, mechIsland.cz + 5.5),
    rotY: -0.6, walkCycle: 0, hatchAngle: 1.15,
    boardPad: null, boardLabel: null,
  };
  mech.char.root.position.copy(mech.pos);
  mech.char.root.rotation.y = mech.rotY;

  function activeCapacity() {
    if (titan.piloted) return 24;
    if (stacker.piloted) return 1;
    const pBonus = (personalBank && personalBank.robot) ? (personalBank.robot.stack * 2) : 0;
    return mech.piloted ? Math.max(16, (state.capacity + pBonus) * 3) : (state.capacity + pBonus);
  }

  function boardMech() {
    if (!mech.unlocked || mech.piloted || mech.boarding) return;
    mech.boarding = true;
    sfxMechBoard();
    const jumpStart = player.pos.clone();
    const chestPos = new THREE.Vector3(mech.pos.x, 1.95, mech.pos.z);
    const startTime = performance.now();
    const dur = 360;
    function stepHop() {
      const p = Math.min(1, (performance.now() - startTime) / dur);
      player.char.root.position.lerpVectors(jumpStart, chestPos, p);
      player.char.root.position.y += Math.sin(p * Math.PI) * 1.9;
      player.char.root.scale.setScalar(1.05 * (1 - p * 0.55));
      if (p < 1) {
        requestAnimationFrame(stepHop);
      } else {
        player.char.root.visible = false;
        player.char.root.scale.setScalar(1.05);
        mech.boarding = false;
        mech.piloted = true;
        player.pos.copy(mech.pos);
        player.rotY = mech.rotY;
        if (mech.boardPad) mech.boardPad.group.visible = false;
        if (mech.boardLabel) mech.boardLabel.visible = false;
        document.getElementById('btn-eject-mech').classList.add('active');
        spawnFloatText(new THREE.Vector3(mech.pos.x, 4.0, mech.pos.z), 'MK-IV SIMD MECH ONLINE! (4× GRAB)', '#fde047');
        updateHUD();
        updateGoal();
      }
    }
    requestAnimationFrame(stepHop);
  }

  function ejectMech() {
    if (!mech.piloted || mech.boarding) return;
    mech.piloted = false;
    mech.reboardCooldown = 1.6;
    sfxMechEject();
    mech.pos.copy(player.pos);
    mech.rotY = player.rotY;
    const outX = mech.pos.x + Math.sin(mech.rotY) * 2.1;
    const outZ = mech.pos.z + Math.cos(mech.rotY) * 2.1;
    if (isPointWalkable(outX, outZ)) player.pos.set(outX, 0, outZ);
    else player.pos.set(mech.pos.x, 0, mech.pos.z + 1.8);
    player.char.root.visible = true;
    player.char.root.position.copy(player.pos);

    if (mech.boardPad) { mech.boardPad.group.position.set(mech.pos.x, 0.02, mech.pos.z); mech.boardPad.group.visible = true; }
    if (mech.boardLabel) { mech.boardLabel.pos.set(mech.pos.x, 3.75, mech.pos.z); mech.boardLabel.visible = true; }
    document.getElementById('btn-eject-mech').classList.remove('active');
    spawnFloatText(new THREE.Vector3(player.pos.x, 2.2, player.pos.z), 'EJECTED MECH', '#38bdf8');
    updateHUD();
  }

  // LVL 9 Colossal Pilotables: Super Mega Titan Robot & Giant Sea-Container Reach-Stacker Forklift
  const titanIsland = ISLANDS[8];
  const titan = {
    unlocked: false, piloted: false, boarding: false, reboardCooldown: 0,
    char: createSuperMegaTitan(),
    pos: new THREE.Vector3(titanIsland.cx + 15.5, 0, titanIsland.cz + 3.0),
    rotY: -1.1, walkCycle: 0, hatchAngle: 1.15,
    boardPad: null, boardLabel: null,
  };
  titan.char.root.position.copy(titan.pos);
  titan.char.root.rotation.y = titan.rotY;

  const stacker = {
    unlocked: false, piloted: false, reboardCooldown: 0,
    char: createContainerStackerModel(),
    pos: new THREE.Vector3(titanIsland.cx + 16.5, 0, titanIsland.cz + 15.0),
    rotY: -1.5,
    boardPad: null, boardLabel: null,
  };
  stacker.char.root.position.copy(stacker.pos);
  stacker.char.root.rotation.y = stacker.rotY;

  let stsCrane = null;
  let megaPress = null;
  let stsLabel = null;

  function activePilot() {
    if (titan.piloted) return 'titan';
    if (stacker.piloted) return 'stacker';
    if (mech.piloted) return 'mech';
    return 'foot';
  }

  function isInsideTitanTerminal(x, z) {
    const pad = 2.8;
    return (
      x >= titanIsland.cx - titanIsland.w / 2 + pad &&
      x <= titanIsland.cx + titanIsland.w / 2 - pad &&
      z >= titanIsland.cz - titanIsland.d / 2 + pad &&
      z <= titanIsland.cz + titanIsland.d / 2 - pad
    );
  }

  function boardTitan() {
    if (!titan.unlocked || titan.piloted || titan.boarding) return;
    if (mech.piloted) ejectMech();
    if (stacker.piloted) ejectStacker();
    titan.boarding = true;
    sfxMechBoard();
    const jumpStart = player.pos.clone();
    const chestPos = new THREE.Vector3(titan.pos.x, 5.2, titan.pos.z);
    const startTime = performance.now();
    const dur = 440;
    function stepHop() {
      const p = Math.min(1, (performance.now() - startTime) / dur);
      player.char.root.position.lerpVectors(jumpStart, chestPos, p);
      player.char.root.position.y += Math.sin(p * Math.PI) * 4.2;
      player.char.root.scale.setScalar(1.05 * (1 - p * 0.65));
      if (p < 1) {
        requestAnimationFrame(stepHop);
      } else {
        player.char.root.visible = false;
        player.char.root.scale.setScalar(1.05);
        titan.boarding = false;
        titan.piloted = true;
        player.pos.copy(titan.pos);
        player.rotY = titan.rotY;
        if (titan.boardPad) titan.boardPad.group.visible = false;
        if (titan.boardLabel) titan.boardLabel.visible = false;
        const btn = document.getElementById('btn-eject-mech');
        btn.textContent = 'EJECT TITAN [E]';
        btn.classList.add('active');
        spawnFloatText(new THREE.Vector3(titan.pos.x, 9.2, titan.pos.z), 'SUPER MEGA TITAN ONLINE! (FEED MEGA PRESS)', '#fde047');
        updateHUD();
        updateGoal();
      }
    }
    requestAnimationFrame(stepHop);
  }

  function ejectTitan() {
    if (!titan.piloted || titan.boarding) return;
    titan.piloted = false;
    titan.reboardCooldown = 1.6;
    sfxMechEject();
    titan.pos.copy(player.pos);
    titan.rotY = player.rotY;
    const outX = titan.pos.x + Math.sin(titan.rotY) * 4.8;
    const outZ = titan.pos.z + Math.cos(titan.rotY) * 4.8;
    if (isPointWalkable(outX, outZ)) player.pos.set(outX, 0, outZ);
    else player.pos.set(titan.pos.x, 0, titan.pos.z + 4.2);
    player.char.root.visible = true;
    player.char.root.position.copy(player.pos);
    if (titan.boardPad) { titan.boardPad.group.position.set(titan.pos.x, 0.02, titan.pos.z); titan.boardPad.group.visible = true; }
    if (titan.boardLabel) { titan.boardLabel.pos.set(titan.pos.x, 9.0, titan.pos.z); titan.boardLabel.visible = true; }
    const btn = document.getElementById('btn-eject-mech');
    btn.textContent = 'EJECT MECH [E]';
    btn.classList.remove('active');
    spawnFloatText(new THREE.Vector3(player.pos.x, 2.4, player.pos.z), 'EJECTED TITAN', '#38bdf8');
    updateHUD();
  }

  function boardStacker() {
    if (!stacker.unlocked || stacker.piloted) return;
    if (mech.piloted) ejectMech();
    if (titan.piloted) ejectTitan();
    // Stash any non-container blocks the player was carrying on foot so the Hyster 32 ONLY ever holds 40ft containers!
    for (let i = player.stack.length - 1; i >= 0; i--) {
      if (player.stack[i].kind !== 'container') {
        const stashed = player.stack.splice(i, 1)[0];
        if (stashed.mesh) scene.remove(stashed.mesh);
        player.footStash.push(stashed.kind);
      }
    }
    if (stacker.stashedContainer) {
      const m = createBitMesh('container');
      scene.add(m);
      player.stack.push({ kind: 'container', mesh: m });
      stacker.stashedContainer = false;
    }
    sfxMechBoard();
    stacker.piloted = true;
    player.char.root.visible = false;
    player.pos.copy(stacker.pos);
    player.rotY = stacker.rotY;
    if (stacker.boardPad) stacker.boardPad.group.visible = false;
    if (stacker.boardLabel) stacker.boardLabel.visible = false;
    const btn = document.getElementById('btn-eject-mech');
    btn.textContent = 'EJECT HYSTER 32 [E]';
    btn.classList.add('active');
    spawnFloatText(new THREE.Vector3(stacker.pos.x, 6.2, stacker.pos.z), 'HYSTER 32 ONLINE! (40FT CONTAINERS ONLY)', '#facc15');
    updateHUD();
    updateGoal();
  }

  function ejectStacker() {
    if (!stacker.piloted) return;
    // Leave any lifted 40ft container on the Hyster 32 spreader and restore player's foot blocks
    for (let i = player.stack.length - 1; i >= 0; i--) {
      if (player.stack[i].kind === 'container') {
        const cItem = player.stack.splice(i, 1)[0];
        if (cItem.mesh) scene.remove(cItem.mesh);
        stacker.stashedContainer = true;
      }
    }
    stacker.piloted = false;
    stacker.reboardCooldown = 1.6;
    sfxMechEject();
    stacker.pos.copy(player.pos);
    stacker.rotY = player.rotY;
    const outX = stacker.pos.x + Math.sin(stacker.rotY) * 3.8;
    const outZ = stacker.pos.z + Math.cos(stacker.rotY) * 3.8;
    if (isPointWalkable(outX, outZ)) player.pos.set(outX, 0, outZ);
    else player.pos.set(stacker.pos.x, 0, stacker.pos.z + 3.2);
    player.char.root.visible = true;
    player.char.root.position.copy(player.pos);
    while (player.footStash.length > 0) {
      const k = player.footStash.pop();
      const bm = createBitMesh(k);
      scene.add(bm);
      player.stack.push({ kind: k, mesh: bm });
    }
    if (stacker.boardPad) { stacker.boardPad.group.position.set(stacker.pos.x, 0.02, stacker.pos.z); stacker.boardPad.group.visible = true; }
    if (stacker.boardLabel) { stacker.boardLabel.pos.set(stacker.pos.x, 6.4, stacker.pos.z); stacker.boardLabel.visible = true; }
    const btn = document.getElementById('btn-eject-mech');
    btn.textContent = 'EJECT MECH [E]';
    btn.classList.remove('active');
    spawnFloatText(new THREE.Vector3(player.pos.x, 2.4, player.pos.z), 'EJECTED HYSTER 32', '#38bdf8');
    updateHUD();
  }

  function ejectYardLoader() {
    if (!reclaim.loader || !reclaim.loader.piloted) return;
    reclaim.loader.piloted = false;
    reclaim.loader.ejectCooldown = 1.6;
    player.char.root.visible = true;
    player.pos.set(reclaim.loader.pos.x + 2.6, 0, reclaim.loader.pos.z);
    player.char.root.position.copy(player.pos);
    const eb = document.getElementById('btn-eject-mech');
    if (eb) { eb.textContent = 'EJECT MECH [E]'; eb.classList.remove('active'); }
    const ab = document.getElementById('btn-vehicle-action');
    if (ab) ab.classList.remove('active');
    sfxMuxClick();
    updateHUD();
  }

  function ejectYardDozer() {
    if (!reclaim.dozer || !reclaim.dozer.piloted) return;
    reclaim.dozer.piloted = false;
    reclaim.dozer.ejectCooldown = 1.6;
    reclaim.dozer.loadResist = 0;
    player.char.root.visible = true;
    player.pos.set(reclaim.dozer.pos.x - 2.8, 0, reclaim.dozer.pos.z);
    player.char.root.position.copy(player.pos);
    const eb = document.getElementById('btn-eject-mech');
    if (eb) { eb.textContent = 'EJECT MECH [E]'; eb.classList.remove('active'); }
    const ab = document.getElementById('btn-vehicle-action');
    if (ab) ab.classList.remove('active');
    sfxMuxClick();
    updateHUD();
  }

  function ejectActiveVehicle() {
    if (titan.piloted) ejectTitan();
    else if (stacker.piloted) ejectStacker();
    else if (reclaim.loader && reclaim.loader.piloted) ejectYardLoader();
    else if (reclaim.dozer && reclaim.dozer.piloted) ejectYardDozer();
    else if (mech.piloted) ejectMech();
  }

  const spawners = [];
  const shipDocks = [];
  const machines = [];
  const unlockPads = [];
  const bots = [];
  const laydownBays = [];
  let laydownHeaderLabel = null;

  function addSpawner(islandId, ox, oz, kind, maxItems = 6, baseInterval = 0.95, subText = '') {
    const isl = ISLANDS[islandId];
    const baseY = isl.y || 0;
    const x = isl.cx + ox, z = isl.cz + oz;
    const def = BIT_DEF[kind];
    const sp = {
      islandId, kind,
      pos: new THREE.Vector3(x, baseY, z),
      trayPos: new THREE.Vector3(x + 1.15, baseY + 0.35, z),
      items: [], maxItems, timer: 0, baseInterval,
    };
    spawners.push(sp);
    const spMod = createSpawnerModel(x, z, kind);
    if (spMod && spMod.position) spMod.position.y = baseY;
    else if (spMod && spMod.group) spMod.group.position.y = baseY;
    createFloorPad(x + 1.15, z, 1.5, 0x1e293b, def.color, kind, baseY);
    createWorldLabel(new THREE.Vector3(x, baseY + 1.8, z), `RAW ${def.label}`, subText || `${def.sub} input`, '', def.color);

    const initCount = baseInterval >= 3.0 ? 1 : Math.min(3, maxItems);
    for (let k = 0; k < initCount; k++) {
      const mesh = createBitMesh(kind);
      mesh.position.set(sp.trayPos.x + ((k % 2) - 0.5) * 0.72, baseY + 0.34 + Math.floor(k / 2) * 0.48, sp.trayPos.z);
      scene.add(mesh);
      sp.items.push({ kind, mesh, ready: true });
    }
    return sp;
  }

  const VEHICLE_LABELS = {
    van: 'PICKUP', truck: 'SEMI-TRUCK', barge: 'CARGO BARGE', ship: 'FREIGHTER',
    heli: 'CARGO HELI', cargoShip: 'CONTAINER SHIP', plane: 'CARGO PLANE', superShip: 'SUPER-CARRIER',
  };

  function addShipDock(islandId, ox, oz, vehicleType = 'van') {
    const isl = ISLANDS[islandId];
    const baseY = isl.y || 0;
    const x = isl.cx + ox, z = isl.cz + oz;
    const lbl = createWorldLabel(new THREE.Vector3(x, baseY + 2.55, z - 1.0), 'CPU ORDER', 'Loading...', 'portal');
    const model = createShipDockModel(x, z, vehicleType);
    if (model && model.group) model.group.position.y = baseY;
    const pad = createFloorPad(x, z - 0.8, 2.0, 0x0f766e, 0x34d399, null, baseY);
    const fillRing = createVehicleFillRing(x, z + 2.0);
    if (fillRing && fillRing.sprite) fillRing.sprite.position.y = baseY + 5.5;
    shipDocks.push({
      islandId, vehicleType,
      pos: new THREE.Vector3(x, baseY, z),
      dropPos: new THREE.Vector3(x, baseY, z - 0.8),
      label: lbl, model, pad, fillRing,
    });
  }

  function createVehicleFillRing(x, z) {
    const canvas = document.createElement('canvas');
    canvas.width = 160; canvas.height = 160;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.75, 1.75, 1);
    sprite.position.set(x, 5.5, z + 0.9);
    sprite.renderOrder = 12;
    scene.add(sprite);

    const draw = (prog, qty, visible = true, color = '#22c55e') => {
      sprite.visible = visible;
      if (!visible) return;
      const frac = qty > 0 ? Math.max(0, Math.min(1, prog / qty)) : 1;
      ctx.clearRect(0, 0, 160, 160);
      // Dark pill badge background
      ctx.beginPath();
      ctx.arc(80, 80, 62, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.fill();
      // Track ring
      ctx.beginPath();
      ctx.arc(80, 80, 52, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 14;
      ctx.stroke();
      // Progress arc
      if (frac > 0.001) {
        ctx.beginPath();
        ctx.arc(80, 80, 52, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.strokeStyle = frac >= 1 ? '#facc15' : color;
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      // Label text
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(qty > 0 ? `${prog}/${qty}` : '✓', 80, 82);
      tex.needsUpdate = true;
    };
    draw(0, 1, false);
    return { sprite, draw };
  }

  function shippedCount(kinds) {
    return kinds.reduce((sum, k) => sum + (state.shipped[k] || 0), 0);
  }
  function refreshSkillPadLabels() {
    unlockPads.forEach((p) => {
      if (p.done || !p.reqShip) return;
      const have = shippedCount(p.reqShip.kinds);
      const rem = Math.max(0, p.cost - p.paid);
      if (have < p.reqShip.qty) {
        p.label.sNode.textContent = `Need ${have}/${p.reqShip.qty} ${p.reqShip.label}`;
      } else {
        p.label.sNode.textContent = `$${rem.toLocaleString()}`;
      }
    });
  }

  function refreshDockLabels() {
    shipDocks.forEach((d) => {
      const isl = ISLANDS[d.islandId];
      const c = getActiveContract(d.islandId);
      const veh = d.model && d.model.vehicle;
      const vehAway = veh && veh.state !== 'docked';
      if (d.fillRing) {
        if (!isl.unlocked || vehAway || !c) {
          d.fillRing.draw(0, 0, false);
        } else {
          const targetDef = BIT_DEF[c.accept[0]];
          d.fillRing.draw(isl.contractProg, c.qty, true, targetDef ? targetDef.hex : '#22c55e');
        }
      }
      if (vehAway) {
        const vName = VEHICLE_LABELS[d.vehicleType] || 'TRANSPORT';
        d.label.tNode.textContent = veh.state === 'departing' ? `${vName} DEPARTING...` : `${vName} RETURNING...`;
        d.label.sNode.textContent = 'WAIT TO LOAD NEXT SHIPMENT';
        d.pad.ringMat.color.setHex(0xf59e0b);
        d.model.archMat.color.setHex(0xf59e0b);
        d.model.archMat.emissive.setHex(0xb45309);
        d.label.el.style.borderColor = '#f59e0b';
        d.label.sNode.style.color = '#fde047';
      } else if (c) {
        const targetDef = BIT_DEF[c.accept[0]];
        d.label.tNode.textContent = `ORDER: ${c.short} (${isl.contractProg}/${c.qty})`;
        d.label.sNode.textContent = `${VEHICLE_LABELS[d.vehicleType] || 'SHIP'} · $${Math.round(c.pay * globalMult()).toLocaleString()} ea`;
        // Colour-code the dock ring, arch & label to the exact block color it wants!
        d.pad.ringMat.color.setHex(targetDef.color);
        d.model.archMat.color.setHex(targetDef.color);
        d.model.archMat.emissive.setHex(targetDef.emissive);
        d.label.el.style.borderColor = targetDef.hex;
        d.label.sNode.style.color = targetDef.hex;
      } else {
        d.label.tNode.textContent = 'SHIP & SELL';
        d.label.sNode.textContent = 'Field Mastered! Any crafted';
        d.pad.ringMat.color.setHex(0x34d399);
        d.model.archMat.color.setHex(0x34d399);
        d.model.archMat.emissive.setHex(0x059669);
        d.label.el.style.borderColor = '#34d399';
        d.label.sNode.style.color = '#6ee7b7';
      }
    });
  }

  function addPad(cfg) {
    if (ISLANDS[cfg.islandId] && ISLANDS[cfg.islandId].disabled) return null;
    if (cfg.islandId > 0 && cfg.cost > 0 && !cfg._n2Scaled) { cfg.cost = Math.round(cfg.cost * levelN2Scale(cfg.islandId)); cfg._n2Scaled = true; }
    const baseY = (ISLANDS[cfg.islandId] && ISLANDS[cfg.islandId].y) || 0;
    const pad = {
      id: cfg.id, islandId: cfg.islandId, title: cfg.title,
      pos: new THREE.Vector3(cfg.x, baseY, cfg.z),
      radius: cfg.radius || 1.55,
      cost: cfg.cost, paid: 0, done: false,
      repeatable: !!cfg.repeatable, visible: !!cfg.visible,
      requiresMastery: cfg.requiresMastery !== undefined ? cfg.requiresMastery : null,
      requiresRobotLv: cfg.requiresRobotLv || 0,
      reqShip: cfg.reqShip || null,
      onUnlock: cfg.onUnlock,
    };
    const colBg = cfg.isMech ? 0x7f1d1d : cfg.isBridge ? 0x064e3b : 0x0f172a;
    const colRing = cfg.ringColor || (cfg.isMech ? 0xfacc15 : cfg.isBridge ? 0x34d399 : 0xfacc15);
    const lblCls = cfg.isMech ? 'mech' : cfg.isBridge ? 'portal' : 'locked';
    pad.floor = createFloorPad(cfg.x, cfg.z, pad.radius, colBg, colRing, null, baseY);
    pad.ring = createProgressRing(cfg.x, cfg.z, pad.radius, colRing, baseY);
    const masteryBadge = pad.requiresMastery !== null
      ? ((ISLANDS[pad.requiresMastery] && ISLANDS[pad.requiresMastery].badge) || `LVL ${pad.requiresMastery + 1}`)
      : '';
    const lockSub = pad.requiresMastery !== null
      ? (pad.requiresRobotLv > 0 ? `Complete ${masteryBadge} + Robot Lv.${pad.requiresRobotLv}` : `Complete ${masteryBadge} Orders`)
      : pad.requiresRobotLv > 0
        ? `$${cfg.cost.toLocaleString()} · Robot Lv.${pad.requiresRobotLv}+`
        : pad.reqShip
          ? `$${cfg.cost.toLocaleString()} · Ship ${pad.reqShip.qty}× ${pad.reqShip.label}`
          : `$${cfg.cost.toLocaleString()}`;
    pad.label = createWorldLabel(
      new THREE.Vector3(cfg.x, baseY + 0.95, cfg.z),
      cfg.title,
      lockSub,
      lblCls,
      cfg.ringColor || null
    );
    setPadVisibility(pad, pad.visible);
    unlockPads.push(pad);
    return pad;
  }

  function setPadVisibility(pad, vis) {
    pad.visible = vis;
    pad.floor.group.visible = vis;
    pad.ring.group.visible = vis;
    pad.label.visible = vis;
  }
  function showPadById(id) {
    const p = unlockPads.find((u) => u.id === id);
    if (p && !p.done) setPadVisibility(p, true);
  }

  function addMachine(cfg) {
    const isl = ISLANDS[cfg.islandId];
    const baseY = isl.y || 0;
    const x = isl.cx + cfg.ox, z = isl.cz + cfg.oz;
    const isDual = cfg.type === 'and' || cfg.type === 'xor' || cfg.type === 'adder' || cfg.type === 'mux' || cfg.type === 'kb';
    const isSimd = cfg.type === 'simd';
    const isCatapult = cfg.type === 'catapult' || cfg.type === 'loop';

    const inACol = cfg.inAColor || cfg.inColor || 0x38bdf8;
    const inBCol = cfg.inBColor || inACol;
    const outCol = cfg.outColor || cfg.accentColor || 0xfacc15;

    let model;
    if (cfg.type === 'shift') model = createBarrelShifterModel(x, z, inACol, outCol);
    else if (isCatapult) model = createCatapultModel(x, z, inACol, outCol);
    else if (cfg.type === 'mux') model = createMuxModel(x, z, inACol, inBCol, outCol);
    else if (isSimd) model = createSimdMuxModel(x, z);
    else model = createGateMachineModel(x, z, inACol, outCol, isDual, inBCol);

    if (model && model.group) model.group.position.y = baseY;
    const m = {
      id: cfg.id, islandId: cfg.islandId, type: cfg.type, unlocked: false,
      pos: new THREE.Vector3(x, baseY, z),
      inPos: (isDual || isSimd) ? null : new THREE.Vector3(x - 1.8, baseY, z),
      inAPos: isDual ? new THREE.Vector3(x - 1.45, baseY, z + 2.0) : null,
      inBPos: isDual ? new THREE.Vector3(x + 1.45, baseY, z + 2.0) : null,
      selPos: cfg.type === 'mux' ? new THREE.Vector3(x, baseY, z + 3.45) : null,
      simdFeedPos: isSimd ? new THREE.Vector3(x, baseY, z + 3.2) : null,
      outPos: isSimd ? new THREE.Vector3(x, baseY, z - 3.2) : isDual ? new THREE.Vector3(x + 2.8, baseY, z) : new THREE.Vector3(x + 1.9, baseY, z),
      inQueue: [], slotA: null, slotB: null,
      simdLanes: [null, null, null, null],
      muxSel: 0, selCooldown: 0,
      sourceMachineId: cfg.sourceMachineId || null,
      targetMachineId: cfg.targetMachineId || null,
      altTargetMachineId: cfg.altTargetMachineId || null,
      outItems: [], maxOut: isSimd ? 24 : 16, procTimer: 0,
      inAColor: inACol, inBColor: inBCol, outColor: outCol,
      inAKind: cfg.inAKind || cfg.inKind || null,
      inBKind: cfg.inBKind || cfg.inAKind || cfg.inKind || null,
      outKind: cfg.outKind || null,
      produces: cfg.produces || (cfg.outKind ? [cfg.outKind] : []),
      inPad: null, inAPad: null, inBPad: null, outPad: null, simdFeedPad: null,
      beaconGlow: null,
      model,
      label: createWorldLabel(new THREE.Vector3(x, baseY + (isSimd ? 3.8 : 2.55), z), cfg.title, cfg.sub, isSimd ? 'mech' : '', outCol),
      labelA: isDual ? createWorldLabel(new THREE.Vector3(x - 1.45, baseY + 0.9, z + 2.0), cfg.inALbl || 'LOAD', 'Empty', '', inACol) : null,
      labelB: isDual ? createWorldLabel(new THREE.Vector3(x + 1.45, baseY + 0.9, z + 2.0), cfg.inBLbl || 'LOAD', 'Empty', '', inBCol) : null,
      labelSel: cfg.type === 'mux' ? createWorldLabel(new THREE.Vector3(x, baseY + 0.9, z + 3.45), 'SEL = 0', 'Step to flip lane', 'portal') : null,
      labelSimdFeed: isSimd ? createWorldLabel(new THREE.Vector3(x, baseY + 1.1, z + 3.2), 'LOAD 4× 64', 'Requires MK-IV Suit', 'mech') : null,
    };
    // Soft additive guidance beacon over the machine (pulses brightly when current order needs this machine!)
    const beaconMat = new THREE.SpriteMaterial({
      map: glowSpriteTex, color: outCol, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const beacon = new THREE.Sprite(beaconMat);
    beacon.scale.set(isSimd ? 7.5 : 4.2, isSimd ? 7.5 : 4.2, 1);
    beacon.position.set(x, baseY + (isSimd ? 2.4 : 1.7), z);
    scene.add(beacon);
    m.beaconGlow = { sprite: beacon, mat: beaconMat, baseScale: isSimd ? 7.5 : 4.2 };

    m.label.visible = false;
    if (m.labelA) m.labelA.visible = false;
    if (m.labelB) m.labelB.visible = false;
    if (m.labelSel) m.labelSel.visible = false;
    if (m.labelSimdFeed) m.labelSimdFeed.visible = false;
    machines.push(m);

    addPad({
      id: cfg.id, islandId: cfg.islandId, title: cfg.padTitle, x, z, radius: isSimd ? 2.2 : isDual ? 1.65 : 1.5,
      cost: cfg.cost, visible: cfg.visible, isMech: isSimd, ringColor: outCol,
      onUnlock: () => {
        m.unlocked = true;
        m.model.group.visible = true;
        if (window._hydratingFactorySnap) {
          m.model.popTime = 1;
          m.model.group.scale.setScalar(1);
        } else {
          m.model.popTime = 0.001;
        }
        if (isSimd) {
          m.simdFeedPad = createFloorPad(m.simdFeedPos.x, m.simdFeedPos.z, 2.25, 0x7f1d1d, 0xfacc15, m.inAKind || 'num64');
          m.outPad = createFloorPad(m.outPos.x, m.outPos.z, 1.85, 0x0f172a, 0xf43f5e, m.outKind || 'vec4');
          m.labelSimdFeed.visible = true;
        } else if (isDual) {
          m.inAPad = createFloorPad(m.inAPos.x, m.inAPos.z, 1.08, 0x1e293b, inACol, m.inAKind, baseY);
          m.inBPad = createFloorPad(m.inBPos.x, m.inBPos.z, 1.08, 0x1e293b, inBCol, m.inBKind, baseY);
          m.outPad = createFloorPad(m.outPos.x, m.outPos.z, 1.18, 0x0f172a, outCol, m.outKind, baseY);
          m.labelA.visible = m.labelB.visible = true;
          if (m.selPos) {
            createFloorPad(m.selPos.x, m.selPos.z, 1.05, 0x064e3b, 0x34d399, null, baseY);
            m.labelSel.visible = true;
          }
        } else if (!isCatapult) {
          m.inPad = createFloorPad(m.inPos.x, m.inPos.z, 1.1, 0x1e293b, inACol, m.inAKind, baseY);
          m.outPad = createFloorPad(m.outPos.x, m.outPos.z, 1.12, 0x0f172a, outCol, m.outKind, baseY);
        } else {
          m.inPad = createFloorPad(m.inPos.x, m.inPos.z, 1.05, 0x1e293b, inACol, m.inAKind);
        }
        m.label.visible = true;
        if (cfg.reveal) cfg.reveal.forEach(showPadById);
        const needsAssembly = !isCatapult && m.type !== 'loop' && !!window._bitFactoryReady && !window._hydratingFactorySnap;
        if (needsAssembly && typeof setMachineMalfunction === 'function') {
          m._localFaultLockUntil = performance.now() + 60000;
          setMachineMalfunction(m, true, 'assembly');
          spawnFloatText(new THREE.Vector3(x, baseY + 2.6, z), `🔧 ASSEMBLE ${cfg.title} TO ACTIVATE!`, '#38bdf8');
          if (typeof openLogicRepairModal === 'function') {
            setTimeout(() => { if (m.malfunction && m.malfunctionReason === 'assembly') openLogicRepairModal(m); }, 260);
          }
        } else {
          spawnFloatText(new THREE.Vector3(x, baseY + 2.5, z), `${cfg.title} ONLINE!`, hexStr(outCol));
        }
        updateGoal();
      },
    });
    return m;
  }

  function addBotHire(cfg) {
    const isl = ISLANDS[cfg.islandId];
    const x = isl.cx + cfg.ox, z = isl.cz + cfg.oz;
    let char;
    if (cfg.vehicle === 'forklift') char = createForkliftModel();
    else if (cfg.vehicle === 'drone') char = createDroneModel();
    else char = createRobot({ bodyColor: cfg.bodyColor, trimColor: cfg.trimColor, eyeColor: cfg.eyeColor, antennaColor: cfg.antColor, scale: 0.88, hat: true });

    const baseY = isl.y || 0;
    const b = {
      id: cfg.id, islandId: cfg.islandId, role: cfg.role, vehicle: cfg.vehicle || 'minion', active: false,
      char, pos: new THREE.Vector3(x, baseY, z), rotY: 0, walkCycle: 0, stack: [],
      capacity: cfg.cap || (cfg.vehicle === 'forklift' ? 6 : cfg.vehicle === 'drone' ? 5 : 4),
      speed: cfg.speed || (cfg.vehicle === 'drone' ? 9.5 : cfg.vehicle === 'forklift' ? 7.8 : 6.4),
      cooldown: 0,
      avoidSide: (bots.length % 2 === 0) ? 1 : -1,
      stuckTimer: 0,
      detourTimer: 0,
      lastCheckX: x,
      lastCheckZ: z,
    };
    b.char.root.visible = false;
    b.char.root.position.copy(b.pos);
    bots.push(b);

    addPad({
      id: cfg.id, islandId: cfg.islandId, title: cfg.title, x, z, radius: 1.45, cost: cfg.cost, visible: cfg.visible,
      ringColor: cfg.vehicle === 'forklift' ? 0xfacc15 : cfg.vehicle === 'drone' ? 0x22d3ee : 0x34d399,
      onUnlock: () => {
        b.active = true;
        b.char.root.visible = true;
        spawnFloatText(new THREE.Vector3(x, 2.4, z), `${cfg.title.replace('HIRE ', '').replace('BUILD ', '')} ONLINE!`, '#7dd3fc');
        updateGoal();
      },
    });
  }

  /* =========================================================================
     POPULATE ALL 8 PROGRESSIVE FIELDS (100% COLOUR-CODED)
     ========================================================================= */

  // --- FIELD 1: BIT SHED (Manual) at (0, 0) ---
  addSpawner(0, -7.2, 3.8, '0', 8, 0.52, 'Blue 0 · Fast');
  addSpawner(0, -7.2, -2.2, '1', 2, 4.0, 'Green 1 · Scarce!');
  addShipDock(0, -0.4, 7.6, 'van');
  addMachine({
    id: 'not1', islandId: 0, inKind: '0', outKind: 'not1', produces: ['not1', 'not0'], type: 'not', ox: -0.4, oz: 1.6, cost: 25, visible: true,
    inColor: BIT_DEF['0'].color, outColor: BIT_DEF['not1'].color,
    title: 'NOT GATE', sub: '0 → 1', padTitle: 'UNLOCK NOT GATE', reveal: ['and1'],
  });
  addMachine({
    id: 'and1', islandId: 0, inAKind: '1', inBKind: '1', outKind: 'and1', produces: ['and1'], type: 'and', ox: -0.4, oz: -4.8, cost: 95, visible: false,
    inAColor: BIT_DEF['1'].color, inBColor: BIT_DEF['1'].color, outColor: BIT_DEF['and1'].color,
    title: 'AND PRESS', sub: '1 + 1 → Yellow 1', padTitle: 'UNLOCK AND PRESS',
    inALbl: 'GREEN 1', inBLbl: 'GREEN 1', reveal: ['xor1'],
  });
  addMachine({
    id: 'xor1', islandId: 0, inAKind: '1', inBKind: '0', outKind: 'xor1', produces: ['xor1'], type: 'xor', ox: 5.6, oz: -4.8, cost: 210, visible: false,
    inAColor: BIT_DEF['1'].color, inBColor: BIT_DEF['0'].color, outColor: BIT_DEF['xor1'].color,
    title: 'XOR FORGE', sub: '1 + 0 → Violet 1', padTitle: 'UNLOCK XOR FORGE',
    inALbl: 'GREEN 1', inBLbl: 'BLUE 0',
  });

  const UPGRADE_TIERS = [
    { cost: 65,   reqShip: { kinds: ['not1'], qty: 2, label: 'Mint 1 (NOT Gate)' } },
    { cost: 170,  reqShip: { kinds: ['and1'], qty: 3, label: 'Yellow 1 (AND Press)' } },
    { cost: 480,  reqShip: { kinds: ['num4'], qty: 3, label: 'Pink 4 (Shifter)' } },
    { cost: 1450, reqShip: { kinds: ['mux0', 'mux1'], qty: 3, label: 'Sky/Rose 128 (MUX)' } },
    { cost: 4800, reqShip: { kinds: ['byte'], qty: 3, label: 'Rainbow 255 Byte' } },
    { cost: 9500, reqShip: { kinds: ['vec4'], qty: 2, label: 'Prismatic 4096 (SIMD)' } },
  ];
  const SPAWNER_TIERS = [
    { cost: 120,  reqShip: { kinds: ['xor1'], qty: 2, label: 'Violet 1 (XOR Forge)' } },
    { cost: 420,  reqShip: { kinds: ['num8'], qty: 3, label: 'Purple 8 (Shifter)' } },
    { cost: 1600, reqShip: { kinds: ['byte'], qty: 2, label: 'Rainbow 255 Byte' } },
  ];

  addPad({
    id: 'upgrade', islandId: 0, title: 'SKILL: SPEED & STACK', x: -7.2, z: 7.6, radius: 1.45,
    cost: UPGRADE_TIERS[0].cost, reqShip: UPGRADE_TIERS[0].reqShip, visible: true, repeatable: true,
    onUnlock: () => {
      const p = unlockPads.find((u) => u.id === 'upgrade');
      state.upgradeLv += 1; state.capacity += 3; state.speed += 0.55;
      spawnFloatText(new THREE.Vector3(p.pos.x, 2.0, p.pos.z), `CARRY ${state.capacity} · FASTER!`, '#38bdf8');
      const nextTier = UPGRADE_TIERS[state.upgradeLv - 1];
      if (!nextTier) { p.done = true; setPadVisibility(p, false); }
      else { p.done = false; p.paid = 0; p.cost = nextTier.cost; p.reqShip = nextTier.reqShip; p.ring.setProgress(0); refreshSkillPadLabels(); }
      updateHUD();
    },
  });
  addPad({
    id: 'spawnerUp', islandId: 0, title: 'SKILL: TURBO SPAWN', x: -7.2, z: -7.2, radius: 1.4,
    cost: SPAWNER_TIERS[0].cost, reqShip: SPAWNER_TIERS[0].reqShip, visible: true, repeatable: true,
    onUnlock: () => {
      const p = unlockPads.find((u) => u.id === 'spawnerUp');
      state.spawnerLv += 1;
      spawners.forEach((sp) => { sp.maxItems = Math.min(12, sp.maxItems + 1); sp.baseInterval = Math.max(0.35, sp.baseInterval * 0.86); });
      spawnFloatText(new THREE.Vector3(p.pos.x, 2.0, p.pos.z), `SPAWNERS LV ${state.spawnerLv}!`, '#facc15');
      const nextTier = SPAWNER_TIERS[state.spawnerLv - 1];
      if (!nextTier) { p.done = true; setPadVisibility(p, false); }
      else { p.done = false; p.paid = 0; p.cost = nextTier.cost; p.reqShip = nextTier.reqShip; p.ring.setProgress(0); refreshSkillPadLabels(); }
    },
  });
  addPad({
    id: 'bridge12', islandId: 0, title: 'BRIDGE TO LVL 2 →', x: 9.0, z: 0, radius: 1.65, cost: 750, visible: true, isBridge: true, requiresMastery: 0,
    onUnlock: () => {
      openBridgeAndIsland(bridge1to2, 1);
      spawnFloatText(new THREE.Vector3(14, 2.6, 0), 'BRIDGE 1 OPEN! CONVEYOR MILL!', '#fb923c');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- FIELD 2: CONVEYOR MILL (Manual + Conveyor) at (30, 0) ---
  addSpawner(1, -9.2, 4.6, '0', 8, 0.58, 'Blue 0 · Fast');
  addSpawner(1, -9.2, -3.6, '1', 3, 3.2, 'Green 1 · Scarce!');
  addShipDock(1, 0, 8.6, 'truck');
  {
    const not2 = addMachine({
      id: 'not2', islandId: 1, inKind: '0', outKind: 'not1', produces: ['not1', 'not0'], type: 'not', ox: -3.2, oz: -6.2, cost: 0, visible: false,
      inColor: BIT_DEF['0'].color, outColor: BIT_DEF['not1'].color,
      title: 'MILL INVERTER', sub: '0 → Mint 1 (Feed Adder!)', padTitle: 'MILL NOT',
    });
    // Pre-built on LVL 2 so you can invert abundant 0s into scarce 1s immediately without altering economy
    not2.unlocked = true;
    not2.model.group.visible = true;
    not2.model.group.scale.setScalar(1);
    not2.inPad = createFloorPad(not2.inPos.x, not2.inPos.z, 1.1, 0x1e293b, not2.inAColor, not2.inAKind);
    not2.outPad = createFloorPad(not2.outPos.x, not2.outPos.z, 1.12, 0x0f172a, not2.outColor, not2.outKind);
    not2.label.visible = true;
    const not2Pad = unlockPads.find((u) => u.id === 'not2');
    if (not2Pad) { not2Pad.done = true; setPadVisibility(not2Pad, false); }
  }
  addMachine({
    id: 'adder2', islandId: 1, inAKind: '1', inBKind: '1', outKind: 'num2', produces: ['num2'], type: 'adder', ox: -3.2, oz: 0.6, cost: 260, visible: true,
    inAColor: BIT_DEF['1'].color, inBColor: BIT_DEF['1'].color, outColor: BIT_DEF['num2'].color,
    title: 'BINARY ADDER', sub: '1 + 1 → 2 (0s waste!)', padTitle: 'UNLOCK ADDER',
    inALbl: 'ANY 1', inBLbl: 'ANY 1', reveal: ['shift2', 'conv2'],
  });
  addMachine({
    id: 'shift2', islandId: 1, inKind: 'num2', outKind: 'num4', produces: ['num4'], type: 'shift', ox: 6.4, oz: 0.6, cost: 440, visible: false,
    inColor: BIT_DEF['num2'].color, outColor: BIT_DEF['num4'].color,
    title: 'SHIFTER (×2)', sub: '2 → 4', padTitle: 'UNLOCK SHIFTER',
  });
  addConveyorBelt({
    id: 'conv2', islandId: 1, x1: -0.2, z1: 0.6, x2: 4.4, z2: 0.6, cost: 340, visible: false,
    colorHex: BIT_DEF['num2'].color, padTitle: 'BUILD CONVEYOR (2→4)',
    srcType: 'machine', srcId: 'adder2', dstType: 'machine', dstId: 'shift2', filterKinds: ['num2'],
  });
  addPad({
    id: 'bridge23', islandId: 1, title: 'BRIDGE TO LVL 3 →', x: 41.0, z: 0, radius: 1.65, cost: 2200, visible: true, isBridge: true, requiresMastery: 1,
    onUnlock: () => {
      openBridgeAndIsland(bridge2to3, 2);
      spawnFloatText(new THREE.Vector3(46, 2.6, 0), 'BRIDGE 2 OPEN! LABOURER YARD!', '#2dd4bf');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- FIELD 3: LABOURER YARD (Minions + Conveyor) at (63, 0) ---
  addSpawner(2, -10.0, 4.4, 'num2', 8, 0.68, 'Orange 2 · Fast');
  addSpawner(2, -10.0, -4.4, 'num4', 3, 3.4, 'Pink 4 · Scarce!');
  addShipDock(2, 0, 10.6, 'barge');
  addMachine({
    id: 'shift3a', islandId: 2, inKind: 'num4', outKind: 'num8', produces: ['num8'], type: 'shift', ox: -3.2, oz: 1.2, cost: 720, visible: true,
    inColor: BIT_DEF['num4'].color, outColor: BIT_DEF['num8'].color,
    title: 'SHIFTER A (4→8)', sub: 'Pink 4 → Purple 8', padTitle: 'UNLOCK SHIFTER A',
    reveal: ['conv3', 'shift3b', 'minion3', 'cat3'],
  });
  addMachine({
    id: 'shift3b', islandId: 2, inKind: 'num8', outKind: 'num16', produces: ['num16'], type: 'shift', ox: 6.2, oz: 1.2, cost: 1100, visible: false,
    inColor: BIT_DEF['num8'].color, outColor: BIT_DEF['num16'].color,
    title: 'SHIFTER B (8→16)', sub: 'Purple 8 → Cyan 16', padTitle: 'UNLOCK SHIFTER B',
  });
  addConveyorBelt({
    id: 'conv3', islandId: 2, x1: -1.1, z1: 1.2, x2: 4.1, z2: 1.2, cost: 850, visible: false,
    colorHex: BIT_DEF['num8'].color, padTitle: 'BUILD CONVEYOR (8→16)',
    srcType: 'machine', srcId: 'shift3a', dstType: 'machine', dstId: 'shift3b', filterKinds: ['num8'],
  });
  addMachine({
    id: 'cat3', islandId: 2, inKind: 'num16', outKind: 'num16', type: 'catapult', ox: 6.2, oz: -5.4, cost: 1250, visible: false,
    inColor: BIT_DEF['num16'].color, outColor: BIT_DEF['num16'].color,
    title: 'ARC CATAPULT', sub: 'Flings Cyan 16 → Dock!', padTitle: 'UNLOCK CATAPULT',
    sourceMachineId: 'shift3b', targetMachineId: null,
  });
  addBotHire({
    id: 'minion3', islandId: 2, role: 'auto', vehicle: 'minion', ox: -9.0, oz: 8.2, cost: 920, visible: false,
    title: 'HIRE LABOURER MINION', bodyColor: 0x10b981, trimColor: 0x047857, eyeColor: 0xa7f3d0, antColor: 0xfacc15,
  });
  addPad({
    id: 'bridge34', islandId: 2, title: 'BRIDGE TO LVL 4 →', x: 77.0, z: 0, radius: 1.65, cost: 5200, visible: true, isBridge: true, requiresMastery: 2,
    onUnlock: () => {
      openBridgeAndIsland(bridge3to4, 3);
      spawnFloatText(new THREE.Vector3(80, 2.6, 0), 'BRIDGE 3 OPEN! FORKLIFT DEPOT!', '#facc15');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- FIELD 4: FORKLIFT DEPOT (Minions + Conveyor + Forklift) at (98, 0) ---
  addSpawner(3, -10.8, 5.2, 'num8', 8, 0.75, 'Purple 8 · Fast');
  addSpawner(3, -10.8, -4.6, 'num16', 3, 4.2, 'Cyan 16 · Scarce!');
  addShipDock(3, 0, 11.4, 'ship');
  addMachine({
    id: 'shift4', islandId: 3, inKind: 'num8', outKind: 'num16', produces: ['num16', 'num32'], type: 'shift', ox: -4.2, oz: 1.0, cost: 1600, visible: true,
    inColor: BIT_DEF['num8'].color, outColor: BIT_DEF['num16'].color,
    title: 'BUS SHIFTER', sub: '8 → 16 → 32', padTitle: 'UNLOCK SHIFTER',
    reveal: ['mux4', 'conv4', 'fork4', 'minion4'],
  });
  addMachine({
    id: 'mux4', islandId: 3, inAKind: 'num16', inBKind: 'num16', outKind: 'mux0', produces: ['mux0', 'mux1'], type: 'mux', ox: 5.2, oz: -2.0, cost: 2400, visible: false,
    inAColor: BIT_DEF['mux0'].color, inBColor: BIT_DEF['mux1'].color, outColor: BIT_DEF['mux0'].color,
    title: '2:1 MULTIPLEXER', sub: '16 → 128', padTitle: 'UNLOCK 2:1 MUX',
    inALbl: 'D0 (SKY)', inBLbl: 'D1 (ROSE)',
  });
  addConveyorBelt({
    id: 'conv4', islandId: 3, x1: -2.1, z1: 1.0, x2: 3.4, z2: 0.0, cost: 1850, visible: false,
    colorHex: BIT_DEF['num16'].color, padTitle: 'BUILD CONVEYOR → MUX',
    srcType: 'machine', srcId: 'shift4', dstType: 'machine', dstId: 'mux4', filterKinds: ['num16', 'num32'],
  });
  addBotHire({
    id: 'minion4', islandId: 3, role: 'feed', vehicle: 'minion', ox: -10.0, oz: 9.2, cost: 1950, visible: false,
    title: 'HIRE MINION FEEDER', bodyColor: 0xf97316, trimColor: 0xc2410c, eyeColor: 0xfef08a, antColor: 0x38bdf8,
  });
  addBotHire({
    id: 'fork4', islandId: 3, role: 'ship', vehicle: 'forklift', ox: 9.5, oz: 8.6, cost: 2800, visible: false,
    title: 'BUILD PALLET FORKLIFT', cap: 6, speed: 8.0,
  });
  addPad({
    id: 'bridge45', islandId: 3, title: 'BRIDGE TO LVL 5 ↑', x: 102, z: -11.8, radius: 1.65, cost: 5200, visible: true, isBridge: true, requiresMastery: 3,
    onUnlock: () => {
      openBridgeAndIsland(bridge4to5, 4);
      spawnFloatText(new THREE.Vector3(98, 2.6, -16), 'BRIDGE 4 OPEN! DRONE BAY!', '#06b6d4');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- FIELD 5: DRONE BAY (Forklift + Cargo Drones) at (98, -33) ---
  addSpawner(4, 10.6, 5.4, 'num16', 8, 0.72, 'Cyan 16 · Fast');
  addSpawner(4, 10.6, -4.4, 'num32', 3, 3.8, 'Lime 32 · Scarce!');
  addShipDock(4, 0, 12.6, 'heli');
  addMachine({
    id: 'shift5', islandId: 4, inKind: 'num16', outKind: 'num64', produces: ['num32', 'num64'], type: 'shift', ox: 3.6, oz: 1.4, cost: 3400, visible: true,
    inColor: BIT_DEF['num16'].color, outColor: BIT_DEF['num64'].color,
    title: 'TURBO SHIFTER', sub: '16→32→Crimson 64', padTitle: 'UNLOCK SHIFTER',
    reveal: ['loop5', 'mux5', 'drone5', 'fork5'],
  });
  addMachine({
    id: 'loop5', islandId: 4, inKind: 'num32', outKind: 'num64', type: 'loop', ox: 3.6, oz: -5.6, cost: 4800, visible: false,
    inColor: BIT_DEF['num32'].color, outColor: BIT_DEF['num64'].color,
    title: 'ARC LOOP FEEDER', sub: 'Loops 32→64, flings 64→MUX', padTitle: 'UNLOCK LOOP FEEDER',
    sourceMachineId: 'shift5', targetMachineId: 'shift5', altTargetMachineId: 'mux5',
  });
  addMachine({
    id: 'mux5', islandId: 4, inAKind: 'num64', inBKind: 'num64', outKind: 'byte', produces: ['byte'], type: 'mux', ox: -5.8, oz: -4.2, cost: 4200, visible: false,
    inAColor: BIT_DEF['num64'].color, inBColor: BIT_DEF['num64'].color, outColor: BIT_DEF['byte'].color,
    title: 'BYTE PACKER MUX', sub: '64 + 64 (BOTH LANES) → 255!', padTitle: 'UNLOCK BYTE MUX',
    inALbl: 'HIGH 64', inBLbl: 'LOW 64',
  });
  addBotHire({
    id: 'drone5', islandId: 4, role: 'ship', vehicle: 'drone', ox: -10.2, oz: 8.4, cost: 4600, visible: false,
    title: 'DEPLOY CARGO DRONE', cap: 5, speed: 9.8,
  });
  addBotHire({
    id: 'fork5', islandId: 4, role: 'feed', vehicle: 'forklift', ox: 10.0, oz: 9.2, cost: 4200, visible: false,
    title: 'BUILD BAY FORKLIFT', cap: 6, speed: 8.2,
  });
  addPad({
    id: 'bridge56', islandId: 4, title: '← BRIDGE TO LVL 6', x: 86.2, z: -36, radius: 1.65, cost: 9800, visible: true, isBridge: true, requiresMastery: 4,
    onUnlock: () => {
      openBridgeAndIsland(bridge5to6, 5);
      spawnFloatText(new THREE.Vector3(80, 2.6, -33), 'BRIDGE 5 OPEN! GANTRY CACHE!', '#ec4899');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- FIELD 6: GANTRY CACHE (Drones + Mag-Rail Crane) at (62, -33) ---
  addSpawner(5, 10.6, 5.0, 'num64', 8, 0.85, 'Crimson 64 · Fast');
  addSpawner(5, 10.6, -4.6, 'num64', 4, 2.4, 'Crimson 64 · Slow');
  addShipDock(5, 0, 12.6, 'cargoShip');
  addMachine({
    id: 'mux6', islandId: 5, inAKind: 'num64', inBKind: 'num64', outKind: 'byte', produces: ['byte'], type: 'mux', ox: 4.2, oz: -1.8, cost: 6500, visible: true,
    inAColor: BIT_DEF['num64'].color, inBColor: BIT_DEF['num64'].color, outColor: BIT_DEF['byte'].color,
    title: 'BYTE PACKER', sub: '64 + 64 (BOTH) → 255', padTitle: 'UNLOCK BYTE MUX',
    inALbl: 'HIGH 64', inBLbl: 'LOW 64', reveal: ['kb6', 'crane6', 'drone6'],
  });
  addMachine({
    id: 'kb6', islandId: 5, inAKind: 'byte', inBKind: 'byte', outKind: 'kb', produces: ['kb'], type: 'kb', ox: -6.4, oz: -1.8, cost: 9200, visible: false,
    inAColor: BIT_DEF['byte'].color, inBColor: BIT_DEF['byte'].color, outColor: BIT_DEF['kb'].color,
    title: '1024 FORGE', sub: '255 + 255 → 1024', padTitle: 'UNLOCK 1KB FORGE',
    inALbl: 'BYTE 255', inBLbl: 'BYTE 255',
  });
  addGantryCrane({
    id: 'crane6', islandId: 5, x1: 6.5, x2: -6.4, z: -1.8, cost: 7800, visible: false,
    colorHex: 0xec4899, padTitle: 'BUILD MAG-RAIL CRANE',
    srcMachineId: 'mux6', dstMachineId: 'kb6',
  });
  addBotHire({
    id: 'drone6', islandId: 5, role: 'auto', vehicle: 'drone', ox: -10.0, oz: 8.6, cost: 8400, visible: false,
    title: 'DEPLOY CACHE DRONE', cap: 6, speed: 10.2,
  });
  addPad({
    id: 'bridge67', islandId: 5, title: '← BRIDGE TO LVL 7', x: 44.2, z: -36, radius: 1.65, cost: 18500, visible: true, isBridge: true, requiresMastery: 5,
    onUnlock: () => {
      openBridgeAndIsland(bridge6to7, 6);
      spawnFloatText(new THREE.Vector3(44, 2.6, -33), 'BRIDGE 6 OPEN! VECTOR CLUSTER!', '#10b981');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- FIELD 7: VECTOR CLUSTER (Full Fleet: Conveyors + Minions + Forklift + Drones) at (25, -33) ---
  addSpawner(6, 11.4, 5.2, 'num64', 10, 0.7, 'Crimson 64 · Fast');
  addSpawner(6, 11.4, -4.8, 'byte', 2, 4.5, 'Rainbow 255 · Scarce!');
  addShipDock(6, 0, 13.4, 'plane');
  addMachine({
    id: 'mux7', islandId: 6, inAKind: 'num64', inBKind: 'num64', outKind: 'byte', produces: ['byte'], type: 'mux', ox: 4.4, oz: -1.6, cost: 12000, visible: true,
    inAColor: BIT_DEF['num64'].color, inBColor: BIT_DEF['num64'].color, outColor: BIT_DEF['byte'].color,
    title: 'VECTOR BYTE MUX', sub: 'Red 64 → Rainbow 255', padTitle: 'UNLOCK VECTOR MUX',
    inALbl: 'RED 64', inBLbl: 'RED 64', reveal: ['kb7', 'conv7', 'fork7', 'drone7'],
  });
  addMachine({
    id: 'kb7', islandId: 6, inAKind: 'byte', inBKind: 'byte', outKind: 'kb', produces: ['kb'], type: 'kb', ox: -6.2, oz: -1.6, cost: 16500, visible: false,
    inAColor: BIT_DEF['byte'].color, inBColor: BIT_DEF['byte'].color, outColor: BIT_DEF['kb'].color,
    title: '1024 FORGE', sub: '255 + 255 → 1024', padTitle: 'UNLOCK 1KB FORGE',
    inALbl: 'BYTE 255', inBLbl: 'BYTE 255',
  });
  addConveyorBelt({
    id: 'conv7', islandId: 6, x1: 7.2, z1: -1.6, x2: -4.2, z2: 0.4, cost: 14000, visible: false,
    colorHex: BIT_DEF['byte'].color, padTitle: 'BUILD HIGH-SPEED BELT',
    srcType: 'machine', srcId: 'mux7', dstType: 'machine', dstId: 'kb7', filterKinds: ['byte'],
  });
  addBotHire({
    id: 'fork7', islandId: 6, role: 'feed', vehicle: 'forklift', ox: 10.2, oz: 9.2, cost: 14500, visible: false,
    title: 'BUILD CLUSTER FORKLIFT', cap: 7, speed: 8.6,
  });
  addBotHire({
    id: 'drone7', islandId: 6, role: 'ship', vehicle: 'drone', ox: -10.8, oz: 9.2, cost: 16000, visible: false,
    title: 'DEPLOY FLEET DRONE', cap: 6, speed: 10.6,
  });
  addPad({
    id: 'bridge78', islandId: 6, title: '← BRIDGE TO LVL 8 (MECH)', x: 0.2, z: -36, radius: 1.65, cost: 34000, visible: true, isBridge: true, requiresMastery: 6,
    onUnlock: () => {
      openBridgeAndIsland(bridge7to8, 7);
      spawnFloatText(new THREE.Vector3(6, 2.8, -33), 'BRIDGE 7 OPEN! SIMD MECH FOUNDRY!', '#fde047');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- FIELD 8: SIMD MECH FOUNDRY (Large MK-IV Mech Suit) at (-14, -33) ---
  addSpawner(7, -12.2, 6.2, 'num32', 12, 0.55, 'Lime 32 · Fast');
  addSpawner(7, -12.2, -5.2, 'num64', 5, 2.2, 'Crimson 64 · Scarce!');
  addShipDock(7, 0, 14.2, 'superShip');

  addPad({
    id: 'mechBay', islandId: 7, title: 'BUILD MK-IV MECH SUIT', x: mechIsland.cx + 9.5, z: mechIsland.cz + 5.5,
    radius: 2.1, cost: 24000, visible: true, isMech: true,
    onUnlock: () => {
      mech.unlocked = true;
      mech.char.root.visible = true;
      mech.boardPad = createFloorPad(mech.pos.x, mech.pos.z, 2.2, 0x7f1d1d, 0xfacc15);
      mech.boardLabel = createWorldLabel(new THREE.Vector3(mech.pos.x, 3.8, mech.pos.z), 'MK-IV SIMD MECH', 'Walk here to CLIMB IN!', 'mech');
      showPadById('simd8');
      showPadById('kb8');
      showPadById('overclock');
      sfxBridgeOpen();
      spawnFloatText(new THREE.Vector3(mech.pos.x, 4.0, mech.pos.z), 'MECH SUIT BUILT! WALK IN TO PILOT!', '#fde047');
      updateGoal();
    },
  });

  addMachine({
    id: 'simd8', islandId: 7, inKind: 'num64', outKind: 'vec4', produces: ['vec4'], type: 'simd', ox: -1.8, oz: -3.2, cost: 32000, visible: true,
    inColor: BIT_DEF['num64'].color, outColor: BIT_DEF['vec4'].color,
    title: '4-LANE SIMD MUX', sub: '4× 64 → 4096', padTitle: 'UNLOCK SIMD MUX',
  });
  addMachine({
    id: 'kb8', islandId: 7, inAKind: 'num32', inBKind: 'num64', outKind: 'kb', produces: ['kb'], type: 'kb', ox: 9.2, oz: -6.8, cost: 38000, visible: false,
    inAColor: BIT_DEF['num32'].color, inBColor: BIT_DEF['num64'].color, outColor: BIT_DEF['kb'].color,
    title: '1024 FORGE', sub: 'EXACT: 32 + 64 → 1024', padTitle: 'UNLOCK 1KB FORGE',
    inALbl: 'LIME 32', inBLbl: 'RED 64',
  });
  // --- LVL 8 INDUSTRIAL LAYDOWN YARD (11 NUMBERED BAYS: 0 -> 1024) ---
  {
    const yardSpecs = [
      // Row 1 (oz = -18.2): 0, 1, 2, 4, 8, 16
      { num: 0,    kind: '0',     ox: -14.0, oz: -18.0 },
      { num: 1,    kind: '1',     ox: -8.4,  oz: -18.0 },
      { num: 2,    kind: 'num2',  ox: -2.8,  oz: -18.0 },
      { num: 4,    kind: 'num4',  ox:  2.8,  oz: -18.0 },
      { num: 8,    kind: 'num8',  ox:  8.4,  oz: -18.0 },
      { num: 16,   kind: 'num16', ox:  14.0, oz: -18.0 },
      // Row 2 (oz = -12.6): 32, 64, 128, 255, 1024
      { num: 32,   kind: 'num32', ox: -12.4, oz: -12.4 },
      { num: 64,   kind: 'num64', ox: -6.2,  oz: -12.4 },
      { num: 128,  kind: 'mux0',  ox:  0.0,  oz: -12.4 },
      { num: 255,  kind: 'byte',  ox:  6.2,  oz: -12.4 },
      { num: 1024, kind: 'kb',    ox:  12.4, oz: -12.4 },
    ];

    const yardApron = new THREE.Mesh(
      new THREE.BoxGeometry(35.5, 0.14, 11.4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.15 })
    );
    yardApron.position.set(mechIsland.cx, 0.04, mechIsland.cz - 15.2);
    yardApron.receiveShadow = true;
    scene.add(yardApron);

    const yardBorderMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.4 });
    const yFront = new THREE.Mesh(new THREE.BoxGeometry(35.7, 0.16, 0.22), yardBorderMat);
    yFront.position.set(mechIsland.cx, 0.08, mechIsland.cz - 9.5);
    const yBack = yFront.clone(); yBack.position.z = mechIsland.cz - 20.9;
    scene.add(yFront, yBack);

    laydownHeaderLabel = createWorldLabel(
      new THREE.Vector3(mechIsland.cx, 3.2, mechIsland.cz - 20.8),
      'LAYDOWN YARD (0 → 1024)',
      '0 / 11 BAYS FILLED',
      'mech'
    );

    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.65, 8);
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.3 });

    yardSpecs.forEach((sp) => {
      const def = BIT_DEF[sp.kind];
      const bx = mechIsland.cx + sp.ox;
      const bz = mechIsland.cz + sp.oz;
      const pad = createFloorPad(bx, bz, 1.85, 0x0f172a, def.color, sp.kind);
      // 4 industrial corner bollards framing each laydown bay
      [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]].forEach(([dx, dz]) => {
        const bMesh = new THREE.Mesh(bollardGeo, bollardMat);
        bMesh.position.set(bx + dx, 0.36, bz + dz);
        bMesh.castShadow = true;
        scene.add(bMesh);
      });
      const lbl = createWorldLabel(
        new THREE.Vector3(bx, 1.6, bz - 1.5),
        `BAY ${def.label}`,
        '0 / 2',
        '',
        def.color
      );
      laydownBays.push({
        num: sp.num,
        kind: sp.kind,
        labelText: def.label,
        color: def.color,
        hex: def.hex,
        pos: new THREE.Vector3(bx, 0, bz),
        pad,
        lbl,
        items: [],
        qty: 2,
      });
    });
  }

  addPad({
    id: 'overclock', islandId: 7, title: 'OVERCLOCK +0.5× ★', x: mechIsland.cx - 14.5, z: mechIsland.cz + 13.0, radius: 1.75, cost: 65000, visible: false, repeatable: true, isBridge: true,
    onUnlock: () => {
      const p = unlockPads.find((u) => u.id === 'overclock');
      state.overclockBonus = Math.min(4.0, state.overclockBonus + 0.5);
      sfxBridgeOpen();
      spawnFloatText(new THREE.Vector3(p.pos.x, 2.8, p.pos.z), `OVERCLOCK ×${globalMult().toFixed(1)}!`, '#34d399');
      if (state.overclockBonus >= 4.0) {
        p.done = true; setPadVisibility(p, false);
      } else {
        p.done = false; p.paid = 0; p.cost = Math.round(p.cost * 2.6);
        p.ring.setProgress(0); p.label.sNode.textContent = `$${p.cost.toLocaleString()}`;
      }
      updateHUD(); refreshDockLabels();
    },
  });

  // Bridge from LVL 8 -> LVL 9 (AGRARIAN PREHISTORIC ERA — CARROT THATCH VILLAGE)
  addPad({
    id: 'bridge89', islandId: 7, title: '← BRIDGE TO LVL 9 (AGRARIAN)', x: -45.5, z: -36, radius: 1.85, cost: 45000, visible: true, isBridge: true, requiresMastery: 7, ringColor: 0x22c55e,
    onUnlock: () => {
      openBridgeAndIsland(bridge8to9, 11);
      spawnFloatText(new THREE.Vector3(-52, 3.2, -36), '🌾 LVL 9 AGRARIAN ERA UNLOCKED! CARROT THATCH VILLAGE!', '#4ade80');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- LEGACY FIELD 9: TITAN CONTAINER TERMINAL (disabled — replaced by Agrarian Era LVL 9-16) ---
  if (!titanIsland.disabled) {
  addSpawner(8, -22.0, -12.0, 'kb', 8, 1.0, '1024 Core · Fast');
  addSpawner(8, -22.0,  2.0,  'vec4', 4, 3.2, '4096 SIMD · Scarce!');

  addPad({
    id: 'titanBay', islandId: 8, title: 'BUILD SUPER MEGA TITAN', x: titan.pos.x, z: titan.pos.z,
    radius: 3.6, cost: 45000, visible: true, isMech: true,
    onUnlock: () => {
      titan.unlocked = true;
      titan.char.root.visible = true;
      titan.boardPad = createFloorPad(titan.pos.x, titan.pos.z, 3.7, 0x7f1d1d, 0xfacc15);
      titan.boardLabel = createWorldLabel(new THREE.Vector3(titan.pos.x, 9.0, titan.pos.z), 'SUPER MEGA TITAN', 'Walk in to PILOT! (Feeds Mega Press)', 'mech');
      showPadById('megaPress9');
      showPadById('stackerBay');
      sfxBridgeOpen();
      spawnFloatText(new THREE.Vector3(titan.pos.x, 9.2, titan.pos.z), 'SUPER MEGA TITAN BUILT!', '#fde047');
      updateGoal();
    },
  });

  addPad({
    id: 'stackerBay', islandId: 8, title: 'BUILD HYSTER 32 CONTAINER FORKLIFT', x: stacker.pos.x, z: stacker.pos.z,
    radius: 2.8, cost: 65000, visible: false, isMech: true,
    onUnlock: () => {
      stacker.unlocked = true;
      stacker.char.root.visible = true;
      stacker.boardPad = createFloorPad(stacker.pos.x, stacker.pos.z, 2.9, 0x713f12, 0xfacc15);
      stacker.boardLabel = createWorldLabel(new THREE.Vector3(stacker.pos.x, 6.4, stacker.pos.z), 'HYSTER 32 FORKLIFT', 'Walk in to DRIVE! (1× 40FT Only)', 'mech');
      sfxBridgeOpen();
      spawnFloatText(new THREE.Vector3(stacker.pos.x, 6.6, stacker.pos.z), 'HYSTER 32 CONTAINER FORKLIFT READY!', '#facc15');
      updateGoal();
    },
  });

  // Colossal Mega Container Press (stamps 2x 1024/4096 blocks into 10x Giant Rectangular 40ft Sea Containers!)
  {
    const px = titanIsland.cx - 5.0;
    const pz = titanIsland.cz - 7.5;
    const model = createMegaContainerPressModel(px, pz);
    model.group.visible = false;
    const inPos = new THREE.Vector3(px - 6.0, 0, pz);
    const outPos = new THREE.Vector3(px + 6.8, 0, pz);
    const inPad = createFloorPad(inPos.x, inPos.z, 2.4, 0x1e293b, BIT_DEF['kb'].color, 'kb');
    const outPad = createFloorPad(outPos.x, outPos.z, 3.0, 0x1e293b, BIT_DEF['container'].color, 'container');
    inPad.group.visible = false; outPad.group.visible = false;
    const lbl = createWorldLabel(new THREE.Vector3(px, 6.8, pz), 'MEGA CONTAINER PRESS', '1× 1024 + 1× 4096 → 40FT', '', BIT_DEF['container'].color);
    const inLbl = createWorldLabel(new THREE.Vector3(inPos.x, 1.5, inPos.z), 'FEED 1024 + 4096', '1024 ✗ · 4096 ✗', '', BIT_DEF['kb'].color);
    lbl.visible = false; inLbl.visible = false;
    megaPress = {
      unlocked: false, pos: new THREE.Vector3(px, 0, pz), inPos, outPos,
      model, inPad, outPad, lbl, inLbl,
      has1024: false, has4096: false, outItems: [], timer: 0, maxOut: 4,
    };
    addPad({
      id: 'megaPress9', islandId: 8, title: 'BUILD MEGA CONTAINER PRESS', x: px, z: pz,
      radius: 2.6, cost: 55000, visible: true, ringColor: 0xf59e0b,
      onUnlock: () => {
        megaPress.unlocked = true;
        megaPress.model.group.visible = true;
        megaPress.inPad.group.visible = true;
        megaPress.outPad.group.visible = true;
        megaPress.lbl.visible = true;
        megaPress.inLbl.visible = true;
        sfxBridgeOpen();
        spawnFloatText(new THREE.Vector3(px, 6.2, pz), 'MEGA CONTAINER PRESS ONLINE!', '#f59e0b');
        updateGoal();
      },
    });
  }

  // Fixed Ship-to-Shore (STS) Sea-Container Crane & Ultra-Large 32-Container Ship on LVL 9 South Quay
  {
    const cx = titanIsland.cx - 2.0;
    const cz = titanIsland.cz + 22.5;
    stsCrane = createSTSCraneAndULCV(cx, cz);
    stsCrane.dropPad = createFloorPad(stsCrane.dropPos.x, stsCrane.dropPos.z, 3.4, 0x0f172a, 0xfacc15, 'container');
    stsLabel = createWorldLabel(
      new THREE.Vector3(cx, 15.2, cz),
      'STS SEA-CONTAINER CRANE (0 / 32)',
      'Drop 40FT Containers Below to Load Ship!',
      'mech'
    );
  }
  } // end !titanIsland.disabled

  /* =========================================================================
     BITWISE SORTING YARD (PLAYABLE FROM LVL 1 VIA SOUTH BRIDGE!)
     Continuous Auto-Feed Hopper (10,2) -> Central Spine (Row 2) -> Zero Bin (0,2)
     Rings on BOTH SIDES (Row 0 North & Row 4 South), HIGHER ORDER FIRST (1024 -> 1)
     Pure Bitwise Shift (>>, <<) & AND/OR/NOT Diverters Only!
     ========================================================================= */
  const bonusIsland = ISLANDS[9];
  const bonusBridge = { open: false, opening: false, planks: [], walkRect: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };
  const reclaimBays = [];

  const MODULE_SHOP_DEFS = [
    { type: 'straight',  name: 'STRAIGHT BELT',    cost: 0,     color: 0x38bdf8, hex: '#38bdf8', desc: 'FREE · Ground belt (R rotate). Place perpendicular over a straight belt to auto-form a + intersection!' },
    { type: 'cross',     name: '+ CROSS / MERGE',  cost: 0,     color: 0x0ea5e9, hex: '#0ea5e9', desc: 'FREE · 4-way + multisection! Crosses 2 perpendicular belts straight through OR merges multiple lanes.' },
    { type: 'corner',    name: 'SHARP BEND ↶ L',   cost: 0,     color: 0x60a5fa, hex: '#60a5fa', desc: 'FREE · Ground 90° sharp LEFT turn (F to mirror). Yellow arrow shows exact exit direction.' },
    { type: 'corner_r',  name: 'SHARP BEND ↷ R',   cost: 0,     color: 0x818cf8, hex: '#818cf8', desc: 'FREE · Ground 90° sharp RIGHT turn. Yellow arrow shows exact exit direction.' },
    { type: 'uturn',     name: '180° HAIRPIN ↩',   cost: 0,     color: 0xc084fc, hex: '#c084fc', desc: 'FREE · 180° U-turn adapter looping onto elevated bridge level (or back down).' },
    { type: 'ramp_up',   name: 'BRIDGE RAMP UP ↗', cost: 0,     color: 0xfbbf24, hex: '#fbbf24', desc: 'FREE · Adapter ramp lifting ground belts smoothly up onto elevated Bridge level.' },
    { type: 'ramp_down', name: 'BRIDGE RAMP DN ↘', cost: 0,     color: 0xf97316, hex: '#f97316', desc: 'FREE · Adapter ramp lowering elevated Bridge lines back to ground belts.' },
    { type: 'bridge',    name: 'ELEV. BRIDGE —',   cost: 0,     color: 0xf59e0b, hex: '#f59e0b', desc: 'FREE · Elevated straight overpass (connect with Ramp UP/DN). Ground belts pass underneath!' },
    { type: 'bridge_l',  name: 'ELEV. BEND ↶ L',   cost: 0,     color: 0xeab308, hex: '#eab308', desc: 'FREE · Elevated 90° LEFT bridge bend on stilts (ground belts pass underneath).' },
    { type: 'bridge_r',  name: 'ELEV. BEND ↷ R',   cost: 0,     color: 0xd97706, hex: '#d97706', desc: 'FREE · Elevated 90° RIGHT bridge bend on stilts (ground belts pass underneath).' },
    { type: 'tdivert_r', name: 'BITWISE GATE ↷ R', cost: 0,     color: 0x2dd4bf, hex: '#2dd4bf', desc: 'FREE · Shift/AND/NOT T-Diverter (R rotate, F mirror!). Outputs TRUE on RIGHT branch (N/E/S/W).' },
    { type: 'tdivert',   name: 'BITWISE GATE ↶ L', cost: 0,     color: 0x14b8a6, hex: '#14b8a6', desc: 'FREE · Shift/AND/NOT T-Diverter (R rotate, F mirror!). Outputs TRUE on LEFT branch (S/W/N/E).' },
    { type: 'minion',        name: 'WORKING ROBOT',    cost: 0,     color: 0x34d399, hex: '#34d399', desc: 'FREE · Walks on foot carrying 1 block from trays or Clog Piles into open Rings.' },
    { type: 'yard_forklift', name: 'YARD FORKLIFT',    cost: 15000, color: 0xfacc15, hex: '#facc15', desc: 'Fast heavy forklift! Carries 3 blocks at once from Clog Piles/trays to Rings.' },
    { type: 'yard_drone',    name: 'SORTING DRONE',    cost: 30000, color: 0x38bdf8, hex: '#38bdf8', desc: 'Flies OVER conveyors! Air-lifts 2 blocks at once from Clogs to Rings.' },
  ];

  // 11 cols x 9 rows 2D Yard Grid centered on Sorting Yard (Row 0 & 8 = outer lanes, Row 1/7 = Rings, Rows 2-3 & 5-6 = inner lanes, Row 4 = Spine)
  const GRID_COLS = 11;
  const GRID_ROWS = 9;
  const SPINE_ROW = 4;
  const GRID_CELL = 4.6;
  const GRID_X0 = bonusIsland.cx - 23.0;
  const GRID_Z0 = bonusIsland.cz - SPINE_ROW * GRID_CELL;
  const DIRS = [
    { id: 0, name: 'W', sym: '←', dx: -1, dz: 0, rotY: 0 },
    { id: 1, name: 'S', sym: '↓', dx: 0,  dz: 1, rotY: Math.PI / 2 },
    { id: 2, name: 'E', sym: '→', dx: 1,  dz: 0, rotY: Math.PI },
    { id: 3, name: 'N', sym: '↑', dx: 0,  dz: -1, rotY: -Math.PI / 2 },
  ];
  function cellWorldPos(col, row) {
    return new THREE.Vector3(GRID_X0 + col * GRID_CELL, 0, GRID_Z0 + row * GRID_CELL);
  }
  function gridKey(col, row) { return `${col},${row}`; }
  function isDiverterType(type) { return type === 'tdivert' || type === 'tdivert_r'; }
  function isUpperTileType(type) { return type === 'bridge' || type === 'bridge_l' || type === 'bridge_r'; }
  function divertBranchDir(tile) { return (tile.dir + (tile.type === 'tdivert_r' ? 3 : 1)) % 4; }

  // 10 Non-Zero Rings on EITHER SIDE of the central Row-2 conveyor belt, HIGHER ORDER NUMBERS FIRST (East -> West)!
  // Zero (0 / and0 / xor0) goes straight to the ZERO BIN at (0, 2)!
  const BAY_GRID_SPECS = [
    // North side (Row 1, with Row 0 open behind & Rows 2-3 open in front!) — highest order first East -> West
    { col: 9, row: 1, num: 1024, kind: 'kb',    label: '1024' },
    { col: 7, row: 1, num: 255,  kind: 'byte',  label: '255' },
    { col: 5, row: 1, num: 64,   kind: 'num64', label: '64' },
    { col: 3, row: 1, num: 16,   kind: 'num16', label: '16' },
    { col: 1, row: 1, num: 4,    kind: 'num4',  label: '4' },
    // South side (Row 7, with Rows 5-6 open in front & Row 8 open behind!) — highest order first East -> West
    { col: 9, row: 7, num: 128,  kind: 'mux0',  label: '128' },
    { col: 7, row: 7, num: 32,   kind: 'num32', label: '32' },
    { col: 5, row: 7, num: 8,    kind: 'num8',  label: '8' },
    { col: 3, row: 7, num: 2,    kind: 'num2',  label: '2' },
    { col: 1, row: 7, num: 1,    kind: '1',     label: '1' },
  ];

  const CONTINUOUS_STREAM_POOL = [
    'kb', 'byte', 'mux0', 'num64', 'num32', 'num16', 'num8', 'num4', 'num2', '1', '0', 'and0',
  ];

  const reclaim = {
    pilePos:     cellWorldPos(10, SPINE_ROW),
    funnelPos:   cellWorldPos(10, SPINE_ROW),
    spoilPos:    cellWorldPos(0, SPINE_ROW),
    spoilBounds: { cx: cellWorldPos(0, SPINE_ROW).x - 2.2, cz: cellWorldPos(0, SPINE_ROW).z, halfX: 4.1, halfZ: 3.9, floorY: 0.44 },
    shopPadPos:  new THREE.Vector3(bonusIsland.cx, 0, bonusIsland.cz - 26.5),
    romPos:      new THREE.Vector3(bonusIsland.cx - 17.5, 0, bonusIsland.cz - 24.5),
    romItems:    [],    // Blocks dumped onto the ROM Sort Pad for Robots/Forklifts/Drones to sort!
    romLabel:    null,
    loader:      null,  // Driveable Yard Wheel Loader (clears Dump Bin / Clogs -> Hopper or ROM Pad!)
    dozer:       null,  // Driveable Yard Bulldozer (pushes & spreads heavy/light blocks out of Zero Bin!)
    pileItems: [],
    funnelQueue: [],
    lineItems: [],      // Blocks moving cell-by-cell on the 2D conveyor grid!
    spoilItems: [],     // Unsorted NON-ZERO blocks that hit (0,SPINE_ROW) and get craned/loaded back
    zerosBinned: 0,     // Zeros (0, and0, xor0) properly routed into the Zero Bin at (0,2)
    streamIdx: 0,
    gridTiles: new Map(), // Ground layer: "col,row" -> { col, row, type, dir, rule, group, label, divertItems }
    upperTiles: new Map(), // Elevated bridge layer: "col,row" -> { col, row, type, dir, group, label }
    clogPiles: new Map(), // "col,row" -> { col, row, pos, items: [{ kind, mesh, ready }], label }
    minions: [],
    forklifts: [],
    drones: [],
    rrCursor: 0,
    feedTimer: 0,
    flowElapsed: 0,
    flowSpeedMult: 1.0,
    incomingTimer: 0,
    liveDeliveries: 0,
    pileSeeded: false,
    shopCooldown: 0,
    grabCrane: {
      trolley: null, cable: null, clawHead: null, jawL: null, jawR: null,
      phase: 'idle', tx: 0, clawY: -1.8, carried: null,
    },
    pileLabel: null,
    funnelLabel: null,
    spoilLabel: null,
    yardLabel: null,
    shopLabel: null,
    controllerUnlocked: false,
    craneUnlocked: true,
    forkliftUnlocked: false,
    labourerUnlocked: false,
  };

  function isFixedGridCell(col, row) {
    if (row === SPINE_ROW && (col === 0 || col === 10)) return true;
    return BAY_GRID_SPECS.some((b) => b.col === col && b.row === row);
  }

  function bayAtCell(col, row) {
    return reclaimBays.find((b) => b.col === col && b.row === row) || null;
  }

  // Pure Bitwise Shift & Logic Gate Evaluator (NO ==, >=, or x==0 shortcuts!)
  function evaluateGateRule(rule, kind) {
    const def = BIT_DEF[kind];
    const x = (kind === 'and0' || kind === 'xor0') ? 0 : (def ? def.num : 0);
    if (!rule) return ((x >>> 0) & 1) === 1;
    const p = rule.param | 0;
    switch (rule.op) {
      case 'shr_bit':  return (((x >>> p) & 1) === 1);
      case 'and_all':  return ((x & p) === p) && p !== 0;
      case 'and_any':  return ((x & p) !== 0);
      case 'not_mask': return (((~x) & p) === p) && p !== 0;
      case 'shl_zero': return (((x << p) & 0xFF) === 0);
      default:         return (((x >>> p) & 1) === 1);
    }
  }

  function formatGateRule(rule) {
    if (!rule) return 'BIT 1 (>>0)';
    const p = Number(rule.param) || 0;
    if (rule.op === 'shr_bit')  return `BIT ${1 << p} (>>${p})`;
    if (rule.op === 'and_all')  return p === 255 ? 'ALL BITS (& 255)' : `ALL & ${p}`;
    if (rule.op === 'and_any')  return `ANY & ${p}`;
    if (rule.op === 'not_mask') return `NONE ~${p}`;
    if (rule.op === 'shl_zero') return `LOW ${8 - p} ZEROS (<<${p})`;
    return `BIT ${1 << p} (>>${p})`;
  }

  function totalClogCount() {
    let n = 0;
    for (const pile of reclaim.clogPiles.values()) n += pile.items.length;
    return n;
  }

  const RING_PASS_TARGET = 3;
  function checkReclaimPass() {
    const activeRings = reclaimBays.filter((b) => b.sortedCount >= RING_PASS_TARGET).length;
    const zerosOk = reclaim.zerosBinned >= RING_PASS_TARGET;
    const unsortedLeaking = reclaim.spoilItems.length;
    ISLANDS[9].contractProg = activeRings;
    if (reclaim.yardLabel) {
      reclaim.yardLabel.tNode.textContent = `BITWISE SORTING YARD (${activeRings}/${reclaimBays.length} RINGS · ZEROS BINNED: ${reclaim.zerosBinned})`;
      reclaim.yardLabel.sNode.textContent = activeRings < reclaimBays.length || !zerosOk
        ? `Route 1024→1 into all 10 Rings (≥${RING_PASS_TARGET} ea) & 0 into Zero Bin using >> / << / AND / NOT!`
        : unsortedLeaking > 2
          ? `Almost there! Stop unsorted non-zeros (${unsortedLeaking}) from hitting the Zero Bin!`
          : `★ CONTINUOUS BITWISE SORT MASTERED! ★`;
    }
    if (activeRings >= reclaimBays.length && zerosOk && unsortedLeaking <= 2 && !state.bonusComplete) {
      state.bonusComplete = true;
      ISLANDS[9].mastered = true;
      sfxBridgeOpen();
      spawnFloatText(new THREE.Vector3(bonusIsland.cx, 5.5, bonusIsland.cz), '★ BITWISE SORTING YARD PASSED! ALL 10 RINGS + ZERO BIN SORTED! ★', '#2dd4bf');
      saveGameStateBPN1();
    }
  }

  function seedGiantPile() {
    if (reclaim.pileSeeded) return;
    reclaim.pileSeeded = true;
    // Pre-prime the Auto-Feed Hopper with a continuous descending wave so blocks flow immediately!
    for (let i = 0; i < CONTINUOUS_STREAM_POOL.length; i++) {
      reclaim.funnelQueue.push(CONTINUOUS_STREAM_POOL[i]);
    }
    if (reclaim.funnelLabel) reclaim.funnelLabel.tNode.textContent = `AUTO-FEED HOPPER (LIVE FLOW)`;
    checkReclaimPass();
  }

  function findReclaimBayForKind(kind) {
    const def = BIT_DEF[kind];
    if (!def || def.num === 0 || kind === 'and0' || kind === 'xor0') return null;
    return reclaimBays.find((b) => b.num === def.num) || null;
  }

  function addChevronArrow(parent, x, y, z, rotY, colorHex = 0x5eead4, sc = 1.0) {
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.9, roughness: 0.25 });
    const grp = new THREE.Group();
    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.72 * sc, 0.08, 0.2 * sc), mat);
    legA.position.set(0.18 * sc, 0, -0.22 * sc);
    legA.rotation.y = Math.PI / 4;
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.72 * sc, 0.08, 0.2 * sc), mat);
    legB.position.set(0.18 * sc, 0, 0.22 * sc);
    legB.rotation.y = -Math.PI / 4;
    grp.add(legA, legB);
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;
    parent.add(grp);
    return grp;
  }

  function buildTileGeometryGroup(type, isGhost = false, ghostValid = true) {
    const def = MODULE_SHOP_DEFS.find((d) => d.type === type) || MODULE_SHOP_DEFS[0];
    const g = new THREE.Group();
    const gCol = ghostValid ? 0x2dd4bf : 0xef4444;
    const darkMat = isGhost
      ? new THREE.MeshStandardMaterial({ color: gCol, emissive: gCol, emissiveIntensity: 0.35, transparent: true, opacity: 0.38 })
      : new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.5 });
    const colMat = isGhost
      ? new THREE.MeshStandardMaterial({ color: gCol, emissive: gCol, emissiveIntensity: 0.65, transparent: true, opacity: 0.62 })
      : new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.32, roughness: 0.35, metalness: 0.4 });
    const beltMat = isGhost
      ? new THREE.MeshStandardMaterial({ color: gCol, emissive: gCol, emissiveIntensity: 0.2, transparent: true, opacity: 0.3 })
      : new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });
    const arrowHex = isGhost ? (ghostValid ? 0xfef08a : 0xfca5a5) : 0x67e8f9;

    if (type === 'bridge') {
      // High-clearance elevated overpass (y=2.30) with outer-corner stilts so ground belts & gates fit cleanly underneath!
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.26, 2.25), colMat);
      deck.position.y = 2.30; deck.castShadow = !isGhost;
      const track = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.14, 1.65), beltMat);
      track.position.y = 2.47;
      const railL = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.22, 0.12), colMat);
      railL.position.set(0, 2.52, -1.08);
      const railR = railL.clone(); railR.position.z = 1.08;
      const post1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.30, 0.24), darkMat);
      post1.position.set(-2.08, 1.15, -2.02);
      const post2 = post1.clone(); post2.position.set(2.08, 1.15, -2.02);
      const post3 = post1.clone(); post3.position.set(-2.08, 1.15, 2.02);
      const post4 = post1.clone(); post4.position.set(2.08, 1.15, 2.02);
      const crossW = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.20, 4.15), darkMat);
      crossW.position.set(-2.08, 2.20, 0);
      const crossE = crossW.clone(); crossE.position.x = 2.08;
      g.add(deck, track, railL, railR, post1, post2, post3, post4, crossW, crossE);
      addChevronArrow(g, -0.75, 2.58, 0, 0, 0xfde047, 1.0);
      addChevronArrow(g,  0.75, 2.58, 0, 0, 0xfde047, 1.0);
    } else if (type === 'bridge_l' || type === 'bridge_r') {
      const signZ = type === 'bridge_l' ? 1 : -1;
      const deckA = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.26, 2.25), colMat);
      deckA.position.set(0.65, 2.30, 0); deckA.castShadow = !isGhost;
      const deckB = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.26, 3.25), colMat);
      deckB.position.set(0, 2.30, 0.65 * signZ); deckB.castShadow = !isGhost;
      const trkA = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.14, 1.65), beltMat);
      trkA.position.set(0.65, 2.47, 0);
      const trkB = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.14, 3.15), beltMat);
      trkB.position.set(0, 2.47, 0.65 * signZ);
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.30, 0.24), darkMat);
      p1.position.set(2.08, 1.15, -2.02);
      const p2 = p1.clone(); p2.position.set(2.08, 1.15, 2.02);
      const p3 = p1.clone(); p3.position.set(-2.08, 1.15, 2.02 * signZ);
      const p4 = p1.clone(); p4.position.set(-2.08, 1.15, -2.02 * signZ);
      const crossE = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.20, 4.15), darkMat);
      crossE.position.set(2.08, 2.20, 0);
      const crossZ = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.20, 0.20), darkMat);
      crossZ.position.set(0, 2.20, 2.02 * signZ);
      g.add(deckA, deckB, trkA, trkB, p1, p2, p3, p4, crossE, crossZ);
      addChevronArrow(g, 1.05, 2.58, 0, 0, arrowHex, 0.9);
      addChevronArrow(g, 0, 2.58, 1.15 * signZ, (Math.PI / 2) * signZ, 0xfde047, 1.05);
    } else if (type === 'ramp_up' || type === 'ramp_down') {
      const isUp = type === 'ramp_up';
      const slopeZ = isUp ? -0.40 : 0.40;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.85, 0.26, 2.3), colMat);
      deck.position.set(0, 1.38, 0); deck.rotation.z = slopeZ; deck.castShadow = !isGhost;
      const track = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.14, 1.72), beltMat);
      track.position.set(0, 1.54, 0); track.rotation.z = slopeZ;
      const tallX = isUp ? -1.95 : 1.95;
      const lowX = isUp ? 1.95 : -1.95;
      const postT1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.20, 0.26), darkMat);
      postT1.position.set(tallX, 1.10, -1.02);
      const postT2 = postT1.clone(); postT2.position.z = 1.02;
      const postL1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.45, 0.26), darkMat);
      postL1.position.set(lowX, 0.22, -1.02);
      const postL2 = postL1.clone(); postL2.position.z = 1.02;
      g.add(deck, track, postT1, postT2, postL1, postL2);
      const a1 = addChevronArrow(g, 0.80, isUp ? 1.32 : 1.96, 0, 0, 0xfde047, 0.95);
      a1.rotation.z = slopeZ;
      const a2 = addChevronArrow(g, -0.80, isUp ? 1.96 : 1.32, 0, 0, 0xfde047, 0.95);
      a2.rotation.z = slopeZ;
    } else if (type === 'uturn') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.36, 3.6), darkMat);
      base.position.y = 0.2; base.castShadow = !isGhost;
      const rim = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.12, 3.7), colMat);
      rim.position.y = 0.42;
      const lowLane = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.35), beltMat);
      lowLane.position.set(0.3, 0.5, 0.85);
      const highDeck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.24, 1.75), colMat);
      highDeck.position.set(0.25, 1.65, -0.72);
      const highLane = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.14, 1.35), beltMat);
      highLane.position.set(0.25, 1.8, -0.72);
      const loopCurve = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 1.65, 14, 1, false, Math.PI, Math.PI), colMat);
      loopCurve.position.set(-1.1, 1.02, 0.05);
      const post1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.6, 0.26), darkMat);
      post1.position.set(1.75, 0.82, -1.4);
      const post2 = post1.clone(); post2.position.set(1.75, 0.82, -0.05);
      g.add(base, rim, lowLane, highDeck, highLane, loopCurve, post1, post2);
      addChevronArrow(g, 0.75, 0.62, 0.85, 0, arrowHex, 0.88);
      addChevronArrow(g, 0.75, 1.92, -0.72, Math.PI, 0xfde047, 0.95);
    } else if (type === 'cross') {
      const baseEW = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.38, 2.35), darkMat);
      baseEW.position.y = 0.22; baseEW.castShadow = !isGhost;
      const baseNS = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.38, 4.45), darkMat);
      baseNS.position.y = 0.22; baseNS.castShadow = !isGhost;
      const rimEW = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.12, 2.5), colMat);
      rimEW.position.y = 0.44;
      const rimNS = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, 4.55), colMat);
      rimNS.position.y = 0.44;
      const beltEW = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.14, 1.72), beltMat);
      beltEW.position.y = 0.50;
      const beltNS = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 4.35), beltMat);
      beltNS.position.y = 0.505;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.16, 12), colMat);
      hub.position.y = 0.54;
      g.add(baseEW, baseNS, rimEW, rimNS, beltEW, beltNS, hub);
      addChevronArrow(g, -1.25, 0.63, 0, 0, 0xfde047, 0.85);
      addChevronArrow(g,  1.25, 0.63, 0, 0, arrowHex, 0.78);
      addChevronArrow(g, 0, 0.63, -1.25, -Math.PI / 2, arrowHex, 0.78);
      addChevronArrow(g, 0, 0.63,  1.25,  Math.PI / 2, arrowHex, 0.78);
    } else if (type === 'corner' || type === 'corner_l' || type === 'corner_r') {
      const signZ = type === 'corner_r' ? -1 : 1;
      const base = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.38, 3.9), darkMat);
      base.position.y = 0.22; base.castShadow = !isGhost;
      const rim = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.12, 4.05), colMat);
      rim.position.y = 0.44;
      const segA = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.75), beltMat);
      segA.position.set(0.85, 0.5, 0);
      const segB = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 2.6), beltMat);
      segB.position.set(0, 0.5, 0.85 * signZ);
      g.add(base, rim, segA, segB);
      addChevronArrow(g, 1.05, 0.62, 0, 0, arrowHex, 0.9);
      addChevronArrow(g, 0, 0.62, 1.15 * signZ, (Math.PI / 2) * signZ, 0xfde047, 1.05);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.38, 2.4), darkMat);
      base.position.y = 0.22; base.castShadow = !isGhost;
      const rim = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.12, 2.55), colMat);
      rim.position.y = 0.44;
      const belt = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.14, 1.75), beltMat);
      belt.position.y = 0.5;
      g.add(base, rim, belt);
      addChevronArrow(g, -0.9, 0.62, 0, 0, arrowHex, 0.95);
      addChevronArrow(g,  0.7, 0.62, 0, 0, arrowHex, 0.95);
      if (isDiverterType(type)) {
        const signZ = type === 'tdivert_r' ? -1 : 1;
        const spur = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.36, 2.3), darkMat);
        spur.position.set(0, 0.22, 1.75 * signZ);
        const spurRim = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 2.4), colMat);
        spurRim.position.set(0, 0.44, 1.75 * signZ);
        const archL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.6, 0.28), colMat);
        archL.position.set(0, 1.25, -1.05);
        const archR = archL.clone(); archR.position.z = 1.05;
        const archTop = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 2.35), colMat);
        archTop.position.set(0, 2.1, 0);
        g.add(spur, spurRim, archL, archR, archTop);
        addChevronArrow(g, 0, 0.62, 1.85 * signZ, (Math.PI / 2) * signZ, 0xfde047, 1.0);
      }
    }
    return g;
  }

  function createGridTile3D(type, col, row, dir, rule) {
    const def = MODULE_SHOP_DEFS.find((d) => d.type === type) || MODULE_SHOP_DEFS[0];
    const g = buildTileGeometryGroup(type, false, true);
    const wp = cellWorldPos(col, row);
    g.position.copy(wp);
    g.rotation.y = DIRS[dir].rotY;
    scene.add(g);

    let lbl = null;
    if (isDiverterType(type)) {
      const bSym = DIRS[(dir + (type === 'tdivert_r' ? 3 : 1)) % 4].sym;
      lbl = createWorldLabel(
        new THREE.Vector3(wp.x, 3.0, wp.z),
        `GATE ${DIRS[dir].sym} (TRUE ${bSym})`,
        formatGateRule(rule),
        'gate',
        def.color
      );
    }
    return { group: g, label: lbl };
  }

  function removeGridTile(col, row, layer = 'auto') {
    const k = gridKey(col, row);
    const targetMap = layer === 'upper'
      ? reclaim.upperTiles
      : layer === 'ground'
        ? reclaim.gridTiles
        : (reclaim.upperTiles.has(k) ? reclaim.upperTiles : reclaim.gridTiles);
    const t = targetMap.get(k);
    if (!t) return false;
    if (t.divertItems) {
      while (t.divertItems.length) {
        const di = t.divertItems.pop();
        if (di && di.mesh) scene.remove(di.mesh);
      }
    }
    scene.remove(t.group);
    if (t.label && t.label.el) t.label.el.remove();
    const wIdx = worldLabels.indexOf(t.label);
    if (wIdx >= 0) worldLabels.splice(wIdx, 1);
    targetMap.delete(k);
    return true;
  }

  function placeGridTile(col, row, type, dir = 0, rule = null, chargeCash = false) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null;
    if (isFixedGridCell(col, row)) return null;
    const def = MODULE_SHOP_DEFS.find((d) => d.type === type);
    if (!def) return null;
    if (chargeCash && def.cost > 0) {
      if (state.cash < def.cost) { sfxGateZero(); return null; }
      state.cash -= def.cost;
    }
    const upper = isUpperTileType(type);
    removeGridTile(col, row, upper ? 'upper' : 'ground');
    const useRule = isDiverterType(type) ? (rule || { op: 'shr_bit', param: 7 }) : null;
    const vis = createGridTile3D(type, col, row, dir, useRule);
    const tile = {
      col, row, type, dir, rule: useRule, upper,
      pos: cellWorldPos(col, row),
      group: vis.group, label: vis.label,
      divertItems: [],
    };
    (upper ? reclaim.upperTiles : reclaim.gridTiles).set(gridKey(col, row), tile);
    if (chargeCash) { sfxUnlock(); updateHUD(); }
    return tile;
  }

  function baySlotPosition(bay, idx, sc) {
    const layer = Math.floor(idx / 4);
    const slot = idx % 4;
    const ox = slot % 2 === 0 ? -0.58 : 0.58;
    const oz = slot < 2 ? -0.52 : 0.52;
    return new THREE.Vector3(bay.pos.x + ox, 0.24 * sc + 0.14 + layer * (0.48 * sc), bay.pos.z + oz);
  }

  // Continuous-flow ring deposit: increments sortedCount forever & cycles visual pallet neatly at 8 blocks!
  function depositIntoReclaimBay(bay, kind, fromPos) {
    if (!bay) return false;
    if (bay.items.length >= bay.qty) {
      // Clear oldest 4 blocks so the continuous stream keeps flowing smoothly into sorted rings!
      for (let k = 0; k < 4; k++) {
        const old = bay.items.shift();
        if (old && old.mesh) scene.remove(old.mesh);
      }
      bay.items.forEach((entry, newIdx) => {
        const s = Math.min(1.4, BIT_DEF[entry.kind].scale || 1.0);
        entry.mesh.position.copy(baySlotPosition(bay, newIdx, s));
      });
    }
    const idx = bay.items.length;
    const mesh = createBitMesh(kind);
    const sc = Math.min(1.4, BIT_DEF[kind].scale || 1.0);
    const dest = baySlotPosition(bay, idx, sc);
    bay.items.push({ kind, mesh });
    bay.sortedCount += 1;
    launchFlyItem(mesh, fromPos, dest, 0.30, 2.0, () => {
      mesh.position.copy(dest);
      mesh.rotation.set(0, 0, 0);
      bay.label.sNode.textContent = `${bay.sortedCount} sorted${bay.sortedCount >= RING_PASS_TARGET ? ' ✓' : ''}`;
      sfxGateOk(bay.pos);
      checkReclaimPass();
      updateHUD();
      updateGoal();
    });
    return true;
  }

  const MAX_YARD_MINIONS = 1;
  const MAX_YARD_FORKLIFTS = 2;
  const MAX_YARD_DRONES = 3;

  function hireReclaimMinion(free = false) {
    if (reclaim.minions.length >= MAX_YARD_MINIONS) { if (!free) sfxGateZero(); return; }
    const def = MODULE_SHOP_DEFS.find((d) => d.type === 'minion');
    if (!free && def && def.cost > 0) {
      if (state.cash < def.cost) { sfxGateZero(); return; }
      state.cash -= def.cost;
    }
    const idx = reclaim.minions.length;
    const sx = bonusIsland.cx - 4 + (idx % 5) * 3.2;
    const sz = bonusIsland.cz - 24.5;
    const ch = createRobot({ bodyColor: 0x14b8a6, trimColor: 0x0f766e, eyeColor: 0xfef08a, antennaColor: 0x38bdf8, scale: 0.96 });
    ch.root.position.set(sx, 0, sz);
    scene.add(ch.root);
    reclaim.minions.push({ char: ch, pos: new THREE.Vector3(sx, 0, sz), rotY: 0, walkCycle: 0, carry: null, carryMesh: null, targetBay: null, toSpoil: false });
    if (!free) {
      sfxUnlock();
      spawnFloatText(new THREE.Vector3(sx, 3.0, sz), 'WORKING ROBOT DEPLOYED!', '#34d399');
      updateHUD();
      renderBuilderUI();
      saveSortingYardMap();
      coopBroadcastWorkers();
    }
  }

  function removeReclaimMinion(silent = false) {
    const mn = reclaim.minions.pop();
    if (!mn) return;
    if (mn.carryMesh) scene.remove(mn.carryMesh);
    if (mn.char && mn.char.root) scene.remove(mn.char.root);
    if (!silent) {
      sfxMuxClick();
      renderBuilderUI();
      saveSortingYardMap();
      coopBroadcastWorkers();
    }
  }

  function hireReclaimForklift(free = false) {
    if (reclaim.forklifts.length >= MAX_YARD_FORKLIFTS) { if (!free) sfxGateZero(); return; }
    const def = MODULE_SHOP_DEFS.find((d) => d.type === 'yard_forklift');
    if (!free) {
      if (!def || state.cash < def.cost) { sfxGateZero(); return; }
      state.cash -= def.cost;
    }
    const idx = reclaim.forklifts.length;
    const sx = bonusIsland.cx + 2 + (idx % 4) * 3.4;
    const sz = bonusIsland.cz - 24.5;
    const model = createForkliftModel();
    model.root.position.set(sx, 0, sz);
    scene.add(model.root);
    reclaim.forklifts.push({ model, pos: new THREE.Vector3(sx, 0, sz), rotY: 0, carry: [], targetBay: null, toFunnel: false });
    if (!free) {
      sfxUnlock();
      spawnFloatText(new THREE.Vector3(sx, 3.6, sz), 'YARD FORKLIFT DEPLOYED!', '#facc15');
      updateHUD();
      renderBuilderUI();
      saveSortingYardMap();
      coopBroadcastWorkers();
    }
  }

  function removeReclaimForklift(silent = false) {
    const fk = reclaim.forklifts.pop();
    if (!fk) return;
    if (fk.carry) fk.carry.forEach((it) => { if (it.mesh) scene.remove(it.mesh); });
    if (fk.model && fk.model.root) scene.remove(fk.model.root);
    if (!silent) {
      sfxMuxClick();
      renderBuilderUI();
      saveSortingYardMap();
      coopBroadcastWorkers();
    }
  }

  function hireReclaimDrone(free = false) {
    if (reclaim.drones.length >= MAX_YARD_DRONES) { if (!free) sfxGateZero(); return; }
    const def = MODULE_SHOP_DEFS.find((d) => d.type === 'yard_drone');
    if (!free) {
      if (!def || state.cash < def.cost) { sfxGateZero(); return; }
      state.cash -= def.cost;
    }
    const idx = reclaim.drones.length;
    const sx = bonusIsland.cx - 8 + (idx % 4) * 4.2;
    const sz = bonusIsland.cz - 24.5;
    const model = createDroneModel();
    model.root.position.set(sx, 4.5, sz);
    scene.add(model.root);
    reclaim.drones.push({ model, pos: new THREE.Vector3(sx, 4.5, sz), rotY: 0, carry: [], targetBay: null, toFunnel: false });
    if (!free) {
      sfxUnlock();
      spawnFloatText(new THREE.Vector3(sx, 5.8, sz), 'SORTING DRONE DEPLOYED!', '#38bdf8');
      updateHUD();
      renderBuilderUI();
      saveSortingYardMap();
      coopBroadcastWorkers();
    }
  }

  function removeReclaimDrone(silent = false) {
    const dr = reclaim.drones.pop();
    if (!dr) return;
    if (dr.carry) dr.carry.forEach((it) => { if (it.mesh) scene.remove(it.mesh); });
    if (dr.model && dr.model.root) scene.remove(dr.model.root);
    if (!silent) {
      sfxMuxClick();
      renderBuilderUI();
      saveSortingYardMap();
      coopBroadcastWorkers();
    }
  }

  // Build Bitwise Sorting Yard 3D structures: Auto-Feed Supply Hopper (10,2), Zero Bin (0,2), Full-Span Grab-Arm Crane, 10 Two-Sided Rings (Row 0 & Row 4)
  {
    const bcx = bonusIsland.cx, bcz = bonusIsland.cz;
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.5 });
    const tealMat   = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.35, metalness: 0.4 });
    const redMat    = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45, metalness: 0.3 });

    // Auto-Feed Supply Hopper at (col=10, row=2) — continuously loads the central Row 2 belt!
    const funGroup = new THREE.Group();
    const funBase = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.0, 4.0), darkMetal);
    funBase.position.y = 0.5; funBase.castShadow = true;
    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.2, 1.9, 4), yellowMat);
    hopper.rotation.y = Math.PI / 4;
    hopper.position.y = 1.9; hopper.castShadow = true;
    const feederPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.2, 12), tealMat);
    feederPipe.position.set(0.6, 3.6, 0);
    const chute = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.48, 1.85), tealMat);
    chute.position.set(-2.1, 0.52, 0);
    funGroup.add(funBase, hopper, feederPipe, chute);
    funGroup.position.copy(reclaim.funnelPos);
    scene.add(funGroup);
    reclaim.funnelLabel = createWorldLabel(
      new THREE.Vector3(reclaim.funnelPos.x, 5.2, reclaim.funnelPos.z),
      'AUTO-FEED HOPPER (LIVE FLOW)',
      'Feeds 1024 → 0 continuously onto Row 2!',
      'mech'
    );

    // Enlarged Drive-In Zero Bin & Unsorted Dump Bunker (open South steel ramp for Loader & Bulldozer!)
    const pitGroup = new THREE.Group();
    const pitFloor = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.24, 9.0), new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.95 }));
    pitFloor.position.y = 0.12;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.35 });
    const wallN = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.35, 0.45), wallMat);
    wallN.position.set(0, 0.68, -4.5); wallN.castShadow = true;
    // Open South drive-in entrance (5.8-wide doorway flanked by short wing walls + sloped steel ramp!)
    const wallSL = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.35, 0.45), wallMat);
    wallSL.position.set(-3.95, 0.68, 4.5); wallSL.castShadow = true;
    const wallSR = wallSL.clone(); wallSR.position.x = 3.95;
    const rampMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.45 });
    const pitRamp = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.16, 2.2), rampMat);
    pitRamp.position.set(0, 0.08, 5.4);
    pitRamp.rotation.x = 0.11;
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.35 });
    const curbL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 2.2), curbMat);
    curbL.position.set(-2.95, 0.16, 5.4);
    const curbR = curbL.clone(); curbR.position.x = 2.95;
    const wallW = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.35, 9.4), wallMat);
    wallW.position.set(-4.7, 0.68, 0); wallW.castShadow = true;
    // Low East lip so the Row 2 conveyor belt dumps cleanly over the rim into the bunker (and Dozer can push over!)
    const wallE = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 9.4), wallMat);
    wallE.position.set(4.7, 0.21, 0);
    pitGroup.add(pitFloor, wallN, wallSL, wallSR, pitRamp, curbL, curbR, wallW, wallE);
    pitGroup.position.set(reclaim.spoilBounds.cx, 0, reclaim.spoilBounds.cz);
    scene.add(pitGroup);
    reclaim.spoilLabel = createWorldLabel(
      new THREE.Vector3(reclaim.spoilBounds.cx, 4.2, reclaim.spoilBounds.cz - 4.6),
      'ZERO BIN & DUMP BUNKER (0 binned · 0 unsorted)',
      'Drive Loader or Dozer in via South Ramp! [SPACE] Scoop / Shove',
      'portal'
    );

    // Full-Span Functional Overhead Grab-Arm Gantry Crane along Row 2 (slim translucent monorail so it never blocks the camera!)
    const gGroup = new THREE.Group();
    gGroup.position.set(bcx, 0, cellWorldPos(0, SPINE_ROW).z);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.5, transparent: true, opacity: 0.28, depthWrite: false });
    const legMat  = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.5, transparent: true, opacity: 0.5 });
    const legW = new THREE.Mesh(new THREE.BoxGeometry(0.45, 10.6, 0.45), legMat);
    legW.position.set(-30.2, 5.3, -4.6);
    const legW2 = legW.clone(); legW2.position.z = 4.6;
    const legE = legW.clone(); legE.position.set(26.5, 5.3, -2.6);
    const legE2 = legW.clone(); legE2.position.set(26.5, 5.3, 2.6);
    const spanBeam = new THREE.Mesh(new THREE.BoxGeometry(58.0, 0.16, 0.24), railMat);
    spanBeam.position.set(-1.8, 10.4, 0);
    const trolley = new THREE.Group();
    trolley.position.set(-23.0, 9.7, 0);
    const cart = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 1.85), darkMetal);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.8, 6), darkMetal);
    cable.position.y = -0.9;
    const clawHead = new THREE.Group();
    clawHead.position.y = -1.8;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.55, 10), yellowMat);
    const jawL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.25, 0.72), darkMetal);
    jawL.position.set(-0.62, -0.58, 0); jawL.rotation.z = 0.25;
    const jawR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.25, 0.72), darkMetal);
    jawR.position.set(0.62, -0.58, 0); jawR.rotation.z = -0.25;
    clawHead.add(hub, jawL, jawR);
    trolley.add(cart, cable, clawHead);
    gGroup.add(legW, legW2, legE, legE2, spanBeam, trolley);
    scene.add(gGroup);
    reclaim.grabCrane.trolley = trolley;
    reclaim.grabCrane.cable = cable;
    reclaim.grabCrane.clawHead = clawHead;
    reclaim.grabCrane.jawL = jawL;
    reclaim.grabCrane.jawR = jawR;
    reclaim.grabCrane.tx = -23.0;

    // Walkable Blueprint Builder Pad right by the North bridge entrance!
    createFloorPad(reclaim.shopPadPos.x, reclaim.shopPadPos.z, 2.2, 0x064e3b, 0x2dd4bf);
    reclaim.shopLabel = createWorldLabel(
      new THREE.Vector3(reclaim.shopPadPos.x, 2.6, reclaim.shopPadPos.z),
      '🏗️ OPEN BUILDER (FREE!)',
      'Place Shift & AND/OR/NOT Diverters + Belts!',
      'portal'
    );

    // ROM SORT PAD: dump bin/clog blocks here with the Wheel Loader (or on foot) so Robots, Forklifts & Drones sort them!
    {
      const rg = new THREE.Group();
      rg.position.copy(reclaim.romPos);
      const chipBase = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 0.24, 4.6),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.4 })
      );
      chipBase.position.y = 0.12;
      rg.add(chipBase);
      const chipGlow = new THREE.Mesh(
        new THREE.BoxGeometry(5.1, 0.06, 4.1),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45 })
      );
      chipGlow.position.y = 0.25;
      rg.add(chipGlow);
      const pinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.25 });
      for (let pi = -2; pi <= 2; pi++) {
        const pinN = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.55), pinMat);
        pinN.position.set(pi * 1.0, 0.11, -2.55);
        rg.add(pinN);
        const pinS = pinN.clone();
        pinS.position.z = 2.55;
        rg.add(pinS);
      }
      scene.add(rg);
      reclaim.romLabel = createWorldLabel(
        new THREE.Vector3(reclaim.romPos.x, 2.7, reclaim.romPos.z),
        'ROM SORT PAD (0)',
        'Dump blocks here — Robots & Drones sort them!',
        'portal'
      );
    }

    // DRIVEABLE YARD WHEEL LOADER (clears Dump Bin / Clogs -> Auto-Feed Hopper OR ROM Sort Pad!)
    {
      const lg = new THREE.Group();
      const yMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.3 });
      const dMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.45 });
      const gMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35, transparent: true, opacity: 0.72 });
      const bMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.65 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 2.8), yMat);
      body.position.set(0, 0.95, -0.35);
      lg.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.15, 1.5), gMat);
      cab.position.set(0, 1.95, -0.55);
      lg.add(cab);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.18, 1.65), yMat);
      roof.position.set(0, 2.56, -0.55);
      lg.add(roof);
      // 4 heavy wheels
      const wGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.46, 14);
      wGeo.rotateZ(Math.PI / 2);
      [[-1.12, 0.55, 0.7], [1.12, 0.55, 0.7], [-1.12, 0.55, -1.25], [1.12, 0.55, -1.25]].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wGeo, dMat);
        w.position.set(wx, wy, wz);
        lg.add(w);
      });
      // Animated hydraulic lift arms + wide scoop bucket pivot
      const bucketPivot = new THREE.Group();
      bucketPivot.position.set(0, 1.05, 0.75);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 1.65), dMat);
      armL.position.set(-0.78, 0, 0.65);
      bucketPivot.add(armL);
      const armR = armL.clone(); armR.position.x = 0.78; bucketPivot.add(armR);
      const bucket = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.95, 1.35), bMat);
      bucket.position.set(0, -0.08, 1.55);
      bucketPivot.add(bucket);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.14, 0.35), yMat);
      lip.position.set(0, -0.48, 2.22);
      bucketPivot.add(lip);
      lg.add(bucketPivot);

      const parkPos = new THREE.Vector3(reclaim.spoilBounds.cx + 2.4, 0, reclaim.spoilBounds.cz + 8.4);
      lg.position.copy(parkPos);
      scene.add(lg);
      const lLbl = createWorldLabel(
        new THREE.Vector3(parkPos.x, 3.6, parkPos.z),
        '🚜 WHEEL LOADER (0/12)',
        'Drive into Zero Bin to auto-scoop · [SPACE] Power Scoop / Dump',
        'mech'
      );
      reclaim.loader = {
        root: lg,
        bucketPivot,
        pos: parkPos.clone(),
        rotY: Math.PI,
        piloted: false,
        remotePilotId: '',
        remotePilotName: '',
        ejectCooldown: 0,
        scoopCooldown: 0,
        dumpCooldown: 0,
        scoopAnim: 0,
        dumpAnim: 0,
        carry: [],
        cap: 12,
        label: lLbl,
      };
    }

    // DRIVEABLE YARD BULLDOZER (plows, pushes & spreads heavy/light blocks out of the Zero Bin across the yard!)
    {
      const dg = new THREE.Group();
      const catMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.38, metalness: 0.32 });
      const trkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.45 });
      const bldMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.72 });
      const hazMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4, metalness: 0.3 });
      // Twin heavy crawler tracks
      const trkL = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.88, 3.2), trkMat);
      trkL.position.set(-1.18, 0.44, -0.15);
      dg.add(trkL);
      const trkR = trkL.clone(); trkR.position.x = 1.18; dg.add(trkR);
      // Heavy engine hood + chassis
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.12, 2.7), catMat);
      hull.position.set(0, 1.05, -0.15);
      dg.add(hull);
      // Exhaust stack
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.1, 8), trkMat);
      stack.position.set(0.55, 2.0, 0.45);
      dg.add(stack);
      // ROPS roll-cage cab
      const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.18, 1.55), catMat);
      cabRoof.position.set(0, 2.62, -0.65);
      dg.add(cabRoof);
      const postGeo = new THREE.BoxGeometry(0.14, 1.12, 0.14);
      [[-0.76, 2.02, -1.32], [0.76, 2.02, -1.32], [-0.76, 2.02, 0.02], [0.76, 2.02, 0.02]].forEach(([px, py, pz]) => {
        const p = new THREE.Mesh(postGeo, trkMat);
        p.position.set(px, py, pz);
        dg.add(p);
      });
      // Twin push arms + wide curved steel bulldozer blade
      const bladeGroup = new THREE.Group();
      bladeGroup.position.set(0, 0, 0);
      const pushL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 1.6), trkMat);
      pushL.position.set(-1.12, 0.55, 1.45);
      bladeGroup.add(pushL);
      const pushR = pushL.clone(); pushR.position.x = 1.12; bladeGroup.add(pushR);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.25, 0.34), bldMat);
      blade.position.set(0, 0.72, 2.25);
      blade.rotation.x = -0.18;
      bladeGroup.add(blade);
      const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.22, 0.55), hazMat);
      tipL.position.set(-2.05, 0.72, 2.38);
      bladeGroup.add(tipL);
      const tipR = tipL.clone(); tipR.position.x = 2.05; bladeGroup.add(tipR);
      dg.add(bladeGroup);

      const dozerPark = new THREE.Vector3(reclaim.spoilBounds.cx - 2.6, 0, reclaim.spoilBounds.cz + 8.4);
      dg.position.copy(dozerPark);
      scene.add(dg);
      const dLbl = createWorldLabel(
        new THREE.Vector3(dozerPark.x, 3.6, dozerPark.z),
        '🚧 BULLDOZER',
        'Walk up to drive! Push & spread blocks out of Zero Bin · [SPACE] Shove',
        'mech'
      );
      reclaim.dozer = {
        root: dg,
        bladeGroup,
        pos: dozerPark.clone(),
        rotY: Math.PI,
        piloted: false,
        remotePilotId: '',
        remotePilotName: '',
        ejectCooldown: 0,
        shoveCooldown: 0,
        shoveAnim: 0,
        loadResist: 0,
        label: dLbl,
      };
    }

    // 10 Grid-Aligned Sorting Rings on BOTH sides of Row 2 (Row 0 North + Row 4 South, Higher Order First!)
    BAY_GRID_SPECS.forEach((spec) => {
      const wp = cellWorldPos(spec.col, spec.row);
      const def = BIT_DEF[spec.kind];
      createFloorPad(wp.x, wp.z, 2.0, 0x0f172a, def.color, spec.kind);
      const lblZ = spec.row === 0 ? wp.z - 2.2 : wp.z + 2.2;
      const lbl = createWorldLabel(new THREE.Vector3(wp.x, 2.1, lblZ), `RING ${spec.label}`, '0 sorted', 'gate');
      reclaimBays.push({ col: spec.col, row: spec.row, num: spec.num, kind: spec.kind, labelText: spec.label, pos: wp, qty: 8, sortedCount: 0, items: [], label: lbl });
    });
    reclaim.yardLabel = createWorldLabel(
      new THREE.Vector3(bcx, 4.4, bcz + 27.5),
      'BITWISE SORTING YARD (0/10 RINGS · ZEROS BINNED: 0)',
      'Route 1024→1 into Rings on both sides & 0 into Zero Bin!',
      'mech'
    );

    // Starter Central Conveyor Spine (SPINE_ROW = 4) + 2 Demo Bitwise Gates (1024 & 255) so continuous flow works immediately!
    placeGridTile(9, SPINE_ROW, 'tdivert_r', 0, { op: 'shr_bit', param: 10 }); // (x>>10)&1 -> catches 1024 North!
    placeGridTile(9, 3, 'straight',  3);
    placeGridTile(9, 2, 'straight',  3);                                       // Feeds North directly into Ring 1024 at (9,1)!
    placeGridTile(8, SPINE_ROW, 'straight',  0);
    placeGridTile(7, SPINE_ROW, 'tdivert_r', 0, { op: 'and_all', param: 255 }); // (x&0xFF)==0xFF -> catches 255 North!
    placeGridTile(7, 3, 'straight',  3);
    placeGridTile(7, 2, 'straight',  3);                                        // Feeds North directly into Ring 255 at (7,1)!
    placeGridTile(6, SPINE_ROW, 'straight',  0);
    placeGridTile(5, SPINE_ROW, 'straight',  0);
    placeGridTile(4, SPINE_ROW, 'straight',  0);
    placeGridTile(3, SPINE_ROW, 'straight',  0);
    placeGridTile(2, SPINE_ROW, 'straight',  0);
    placeGridTile(1, SPINE_ROW, 'straight',  0);
    hireReclaimMinion(true);
    seedGiantPile();
  }

  // Live 3D In-World Construction Mode (Good Company style floating palette + 3D holographic ghost!)
  const btnYardShop = document.getElementById('btn-yard-shop');
  const buildHudEl = document.getElementById('build-hud');
  const shopGridEl = document.getElementById('shop-grid');
  const builderInspectorEl = document.getElementById('builder-inspector');
  const btnInspectTool = document.getElementById('btn-inspect-tool');
  const btnRotateTool = document.getElementById('btn-rotate-tool');
  const btnDemolishTool = document.getElementById('btn-demolish-tool');
  const btnCloseShop = document.getElementById('btn-close-shop');
  const btnClearLine = document.getElementById('btn-clear-line');
  const btnZoomOut = document.getElementById('btn-zoom-out');
  const btnZoomIn = document.getElementById('btn-zoom-in');
  const btnZoomFit = document.getElementById('btn-zoom-fit');

  const buildMode = {
    active: false,
    tool: 'straight',
    dir: 0,           // 0:W, 1:S, 2:E, 3:N
    manualDir: false, // True when user explicitly rotated with R/button on current cell
    spinCell: null,   // { col, row, layer, spun } while holding & dragging to spin a placed tile
    zoom: 3.10,       // Frustum multiplier: 0.95 (close) .. 4.6 (full wider board visible!)
    hoverCell: null,  // { col, row }
    inspectedCell: null,
    dragging: false,
    panning: false,
    panLastX: 0,
    panLastY: 0,
    touchPts: new Map(),
    pinchDist: 0,
    dragButton: 0,
    lastPaintKey: '',
    camTarget: new THREE.Vector3(bonusIsland.cx - 1.5, 0, bonusIsland.cz),
    gridGroup: null,
    ghostGroup: null,
    ghostType: null,
    ghostValid: null,
    raycaster: new THREE.Raycaster(),
    groundPlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    ndc: new THREE.Vector2(),
    hitPt: new THREE.Vector3(),
  };

  // Subtle 3D floor grid guide shown only while Construction Mode is active
  {
    const gg = new THREE.Group();
    const lineMat = new THREE.LineBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.36 });
    const xMin = GRID_X0 - GRID_CELL / 2;
    const xMax = GRID_X0 + (GRID_COLS - 0.5) * GRID_CELL;
    const zMin = GRID_Z0 - GRID_CELL / 2;
    const zMax = GRID_Z0 + (GRID_ROWS - 0.5) * GRID_CELL;
    const pts = [];
    for (let c = 0; c <= GRID_COLS; c++) {
      const x = xMin + c * GRID_CELL;
      pts.push(new THREE.Vector3(x, 0.11, zMin), new THREE.Vector3(x, 0.11, zMax));
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      const z = zMin + r * GRID_CELL;
      pts.push(new THREE.Vector3(xMin, 0.11, z), new THREE.Vector3(xMax, 0.11, z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    gg.add(new THREE.LineSegments(geo, lineMat));
    gg.visible = false;
    scene.add(gg);
    buildMode.gridGroup = gg;
  }

  function updateRotateBtn() {
    if (btnRotateTool) btnRotateTool.textContent = `↻ [R]: ${DIRS[buildMode.dir].sym} ${DIRS[buildMode.dir].name}`;
    if (btnDemolishTool) btnDemolishTool.classList.toggle('active', buildMode.tool === 'demolish');
    if (btnInspectTool) btnInspectTool.classList.toggle('active', buildMode.tool === 'inspect');
  }

  function updateBuildGhost() {
    if (!buildMode.active || !buildMode.hoverCell) {
      if (buildMode.ghostGroup) buildMode.ghostGroup.visible = false;
      return;
    }
    const { col, row } = buildMode.hoverCell;
    const inBounds = col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;
    if (!inBounds) {
      if (buildMode.ghostGroup) buildMode.ghostGroup.visible = false;
      return;
    }
    const isDemo = buildMode.tool === 'demolish';
    const isInspect = buildMode.tool === 'inspect';
    const hasTileHere = reclaim.upperTiles.has(gridKey(col, row)) || reclaim.gridTiles.has(gridKey(col, row));
    const valid = (isDemo || isInspect) ? hasTileHere : !isFixedGridCell(col, row);
    const wantType = isDemo ? 'demolish' : isInspect ? 'inspect' : buildMode.tool;

    if (!buildMode.ghostGroup || buildMode.ghostType !== wantType || buildMode.ghostValid !== valid) {
      if (buildMode.ghostGroup) scene.remove(buildMode.ghostGroup);
      let g;
      if (isDemo) {
        g = new THREE.Group();
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(4.2, 1.4, 4.2),
          new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.55, transparent: true, opacity: valid ? 0.42 : 0.14 })
        );
        box.position.y = 0.72;
        g.add(box);
      } else if (isInspect) {
        g = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.BoxGeometry(4.35, 0.28, 4.35),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: valid ? 0.7 : 0.2, transparent: true, opacity: valid ? 0.42 : 0.12 })
        );
        ring.position.y = 0.18;
        g.add(ring);
      } else {
        g = buildTileGeometryGroup(wantType, true, valid);
      }
      scene.add(g);
      buildMode.ghostGroup = g;
      buildMode.ghostType = wantType;
      buildMode.ghostValid = valid;
    }
    buildMode.ghostGroup.visible = true;
    const wp = cellWorldPos(col, row);
    buildMode.ghostGroup.position.set(wp.x, 0.06, wp.z);
    buildMode.ghostGroup.rotation.y = (isDemo || isInspect) ? 0 : DIRS[buildMode.dir].rotY;
  }

  function tileOutputsToward(nt, d) {
    if (!nt) return false;
    if (nt.type === 'corner' || nt.type === 'corner_l' || nt.type === 'bridge_l') return ((nt.dir + 1) % 4) === d;
    if (nt.type === 'corner_r' || nt.type === 'bridge_r') return ((nt.dir + 3) % 4) === d;
    if (nt.type === 'uturn') return ((nt.dir + 2) % 4) === d;
    if (isDiverterType(nt.type)) return nt.dir === d || divertBranchDir(nt) === d;
    return nt.dir === d;
  }

  function autoDetectTileDir(col, row, type) {
    if (!type || type === 'demolish' || type === 'minion' || type === 'yard_forklift' || type === 'yard_drone') return null;
    const upper = isUpperTileType(type);
    const map = upper ? reclaim.upperTiles : reclaim.gridTiles;

    // 1. Continue flow from any adjacent same-layer belt (or Auto-Feed Hopper / Ramp Up) pointing INTO (col, row)
    for (let d = 0; d < 4; d++) {
      const nc = col - DIRS[d].dx;
      const nr = row - DIRS[d].dz;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      if (!upper && nc === 10 && nr === SPINE_ROW && d === 0) return 0; // Auto-Feed Hopper feeds West into (9,SPINE_ROW)
      const nt = map.get(gridKey(nc, nr));
      if (nt && tileOutputsToward(nt, d)) return d;
      if (upper) {
        const gt = reclaim.gridTiles.get(gridKey(nc, nr));
        if (gt && (gt.type === 'ramp_up' || gt.type === 'uturn') && tileOutputsToward(gt, d)) return d;
      } else if (type === 'ramp_down') {
        const ut = reclaim.upperTiles.get(gridKey(nc, nr));
        if (ut && tileOutputsToward(ut, d)) return d;
      }
    }

    // 2. Otherwise align exit into an adjacent Sorting Ring, Zero Bin (0,2), or receiving belt
    for (let d = 0; d < 4; d++) {
      const nc = col + DIRS[d].dx;
      const nr = row + DIRS[d].dz;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      const isRingOrBin = !upper && (!!bayAtCell(nc, nr) || (nc === 0 && nr === SPINE_ROW));
      const nextT = map.get(gridKey(nc, nr));
      const feedsNext = nextT && nextT.dir !== ((d + 2) % 4);
      if (isRingOrBin || feedsNext) {
        if (type === 'corner' || type === 'corner_l' || type === 'bridge_l') return (d + 3) % 4;
        if (type === 'corner_r' || type === 'bridge_r') return (d + 1) % 4;
        return d;
      }
    }
    return null;
  }

  function raycastYardWorldPt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    buildMode.ndc.set(((clientX - rect.left) / w) * 2 - 1, -((clientY - rect.top) / h) * 2 + 1);
    buildMode.raycaster.setFromCamera(buildMode.ndc, camera);
    return buildMode.raycaster.ray.intersectPlane(buildMode.groundPlane, buildMode.hitPt);
  }

  function raycastYardCell(clientX, clientY) {
    const hit = raycastYardWorldPt(clientX, clientY);
    if (!hit) return null;
    const col = Math.round((hit.x - GRID_X0) / GRID_CELL);
    const row = Math.round((hit.z - GRID_Z0) / GRID_CELL);
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null;
    return { col, row };
  }

  function applyBuildActionAt(col, row, button = 0, isDrag = false) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return;
    const key = gridKey(col, row);
    if (isDrag && buildMode.lastPaintKey === key) return;
    buildMode.lastPaintKey = key;

    // Right-click or Demolish tool removes upper bridge first if present, otherwise ground tile
    if (button === 2 || buildMode.tool === 'demolish') {
      if (removeGridTile(col, row, 'auto')) {
        if (buildMode.inspectedCell && buildMode.inspectedCell.col === col && buildMode.inspectedCell.row === row) {
          buildMode.inspectedCell = null;
          renderInspector();
        }
        sfxMuxClick();
        updateBuildGhost();
        saveSortingYardMap();
        coopSend({ kind: 'tile_remove', col, row, layer: 'auto' });
      }
      return;
    }

    const existingGround = reclaim.gridTiles.get(key);
    const existingUpper = reclaim.upperTiles.get(key);

    // Picker / Modification Mode ('inspect'): select & edit/spin ANY existing module without ever replacing it!
    if (buildMode.tool === 'inspect') {
      if (isDrag) return;
      if (existingGround || existingUpper) {
        let pickLayer = existingGround ? 'ground' : 'upper';
        // If both layers exist on this cell and one is already selected, clicking toggles between ground & upper!
        if (existingGround && existingUpper && buildMode.inspectedCell && buildMode.inspectedCell.col === col && buildMode.inspectedCell.row === row) {
          pickLayer = buildMode.inspectedCell.layer === 'ground' ? 'upper' : 'ground';
        }
        buildMode.inspectedCell = { col, row, layer: pickLayer };
        buildMode.spinCell = { col, row, layer: pickLayer, spun: false };
        renderInspector();
        sfxMuxClick();
      } else {
        buildMode.inspectedCell = null;
        renderInspector();
      }
      updateBuildGhost();
      return;
    }

    const placingUpper = isUpperTileType(buildMode.tool);
    const existingSameLayer = placingUpper ? existingUpper : existingGround;

    // Left-click on an existing Bitwise Diverter (when not placing an upper bridge over it!) opens the Tile Programmer & allows hold-drag spin!
    if (!isDrag && !placingUpper && existingGround && isDiverterType(existingGround.type)) {
      buildMode.inspectedCell = { col, row, layer: 'ground' };
      buildMode.spinCell = { col, row, layer: 'ground', spun: false };
      renderInspector();
      sfxMuxClick();
      return;
    }

    if (isFixedGridCell(col, row)) {
      if (!isDrag) sfxGateZero();
      return;
    }
    if (!buildMode.tool || buildMode.tool === 'minion' || buildMode.tool === 'yard_forklift' || buildMode.tool === 'yard_drone') return;

    // Auto-detect orientation from neighboring belts/hopper/rings unless manually rotated with R
    if (!buildMode.manualDir) {
      const detected = autoDetectTileDir(col, row, buildMode.tool);
      if (detected !== null) {
        buildMode.dir = detected;
        updateRotateBtn();
      }
    }

    // If clicking an identical existing tile on the same layer, still allow hold-and-drag to spin it!
    if (existingSameLayer && existingSameLayer.type === buildMode.tool && existingSameLayer.dir === buildMode.dir) {
      if (!isDrag) {
        buildMode.inspectedCell = { col, row, layer: placingUpper ? 'upper' : 'ground' };
        buildMode.spinCell = { col, row, layer: placingUpper ? 'upper' : 'ground', spun: false };
        renderInspector();
      }
      return;
    }

    // Auto-convert perpendicular ground straight belts into a 4-way '+' multisection intersection!
    let placeType = buildMode.tool;
    if (placeType === 'straight' && existingGround && existingGround.type === 'straight' && (existingGround.dir % 2) !== (buildMode.dir % 2)) {
      placeType = 'cross';
    }

    const placed = placeGridTile(col, row, placeType, buildMode.dir, null, true);
    if (placed) {
      if (!isDrag) {
        buildMode.spinCell = { col, row, layer: placed.upper ? 'upper' : 'ground', spun: false };
      }
      if (isDiverterType(placed.type) || !isDrag) {
        buildMode.inspectedCell = { col, row, layer: placed.upper ? 'upper' : 'ground' };
        renderInspector();
      }
      updateBuildGhost();
      saveSortingYardMap();
      coopSend({ kind: 'tile_place', col, row, type: placed.type, dir: placed.dir, rule: placed.rule ? { op: placed.rule.op, param: placed.rule.param } : null });
    }
  }

  function t_lbl(tile) {
    if (tile.label) {
      const bSym = DIRS[divertBranchDir(tile)].sym;
      tile.label.tNode.textContent = `GATE ${DIRS[tile.dir].sym} (TRUE ${bSym})`;
    }
  }

  function renderInspector() {
    if (!builderInspectorEl) return;
    if (!buildMode.inspectedCell) {
      builderInspectorEl.hidden = true;
      return;
    }
    const inspKey = gridKey(buildMode.inspectedCell.col, buildMode.inspectedCell.row);
    const tile = (buildMode.inspectedCell.layer === 'upper' ? reclaim.upperTiles.get(inspKey) : reclaim.gridTiles.get(inspKey)) || reclaim.upperTiles.get(inspKey) || reclaim.gridTiles.get(inspKey);
    if (!tile) {
      builderInspectorEl.hidden = true;
      return;
    }
    builderInspectorEl.hidden = false;
    builderInspectorEl.replaceChildren();
    const head = document.createElement('div');
    head.className = 'builder-palette-head';
    head.textContent = 'BITWISE GATE PROGRAMMER';
    builderInspectorEl.appendChild(head);

    const def = MODULE_SHOP_DEFS.find((d) => d.type === tile.type);
    const title = document.createElement('strong');
    title.textContent = `${def ? def.name : tile.type} (${tile.col}, ${tile.row}) — ${DIRS[tile.dir].sym} ${DIRS[tile.dir].name}`;
    builderInspectorEl.appendChild(title);

    if (isDiverterType(tile.type)) {
      const f1 = document.createElement('div');
      f1.className = 'insp-field';
      const l1 = document.createElement('label'); l1.textContent = 'Filter Rule (Yellow Branch):';
      const selOp = document.createElement('select');
      [
        ['shr_bit',  '>> Check 1 Bit (Shift Right)'],
        ['and_all',  '& Has ALL Bits (AND)'],
        ['and_any',  '& Has ANY Bit (AND)'],
        ['not_mask', '~ Has NONE of Bits (NOT)'],
        ['shl_zero', '<< Ends With Zeros (Shift Left)'],
      ].forEach(([val, txt]) => {
        const opt = document.createElement('option');
        opt.value = val; opt.textContent = txt;
        if (tile.rule && tile.rule.op === val) opt.selected = true;
        selOp.appendChild(opt);
      });
      selOp.addEventListener('change', () => {
        tile.rule.op = selOp.value;
        if (selOp.value === 'shr_bit') tile.rule.param = 7;
        else if (selOp.value === 'and_all') tile.rule.param = 255;
        else if (selOp.value === 'and_any') tile.rule.param = 0xAA;
        else if (selOp.value === 'not_mask') tile.rule.param = 0xFF;
        else tile.rule.param = 1;
        if (tile.label) tile.label.sNode.textContent = formatGateRule(tile.rule);
        renderInspector();
        saveSortingYardMap();
        coopSend({ kind: 'tile_update', col: tile.col, row: tile.row, layer: tile.upper ? 'upper' : 'ground', type: tile.type, dir: tile.dir, rule: tile.rule ? { op: tile.rule.op, param: tile.rule.param } : null });
      });
      f1.appendChild(l1); f1.appendChild(selOp);
      builderInspectorEl.appendChild(f1);

      const f2 = document.createElement('div');
      f2.className = 'insp-field';
      const l2 = document.createElement('label');
      l2.textContent = tile.rule.op === 'shr_bit'
        ? 'Which Bit to Check:'
        : tile.rule.op === 'shl_zero'
          ? 'How Many Low Zeros:'
          : 'Which Bits to Match:';
      const selP = document.createElement('select');
      const choices = tile.rule.op === 'shr_bit'
        ? [10, 7, 6, 5, 4, 3, 2, 1, 0].map((k) => [k, `${1 << k} bit  (>> ${k})`])
        : tile.rule.op === 'shl_zero'
          ? [1, 2, 3, 4, 5, 6, 7, 8].map((k) => [k, `Bottom ${8 - k} bits are 0  (<< ${k})`])
          : [
              [0xFF, 'All 8 bits ON (catches 255!)'],
              [0xAA, '128, 32, 8, 2 bits'],
              [0x55, '64, 16, 4, 1 bits'],
              [0xF0, 'Big bits (128, 64, 32, 16)'],
              [0x0F, 'Small bits (8, 4, 2, 1)'],
              [0xC0, 'Top pair (128, 64)'],
              [0x30, 'Upper-mid pair (32, 16)'],
              [0x0C, 'Lower-mid pair (8, 4)'],
              [0x03, 'Bottom pair (2, 1)'],
            ];
      choices.forEach(([v, txt]) => {
        const opt = document.createElement('option');
        opt.value = String(v); opt.textContent = txt;
        if (Number(tile.rule.param) === v) opt.selected = true;
        selP.appendChild(opt);
      });
      selP.addEventListener('change', () => {
        tile.rule.param = Number(selP.value);
        if (tile.label) tile.label.sNode.textContent = formatGateRule(tile.rule);
        renderInspector();
        saveSortingYardMap();
        coopSend({ kind: 'tile_update', col: tile.col, row: tile.row, layer: tile.upper ? 'upper' : 'ground', type: tile.type, dir: tile.dir, rule: tile.rule ? { op: tile.rule.op, param: tile.rule.param } : null });
      });
      f2.appendChild(l2); f2.appendChild(selP);
      builderInspectorEl.appendChild(f2);

      // Live visual preview of which exact blocks turn onto the Yellow Branch vs go Straight!
      const previewWrap = document.createElement('div');
      previewWrap.className = 'insp-preview';
      const pLbl = document.createElement('div');
      pLbl.className = 'insp-preview-lbl';
      pLbl.textContent = 'Yellow Branch catches:';
      previewWrap.appendChild(pLbl);
      const chipRow = document.createElement('div');
      chipRow.className = 'insp-preview-chips';
      const sampleBlocks = [
        ['kb', '1024'], ['byte', '255'], ['mux0', '128'], ['num64', '64'],
        ['num32', '32'], ['num16', '16'], ['num8', '8'], ['num4', '4'],
        ['num2', '2'], ['1', '1'], ['0', '0'],
      ];
      sampleBlocks.forEach(([kind, lbl]) => {
        const hit = evaluateGateRule(tile.rule, kind);
        const chip = document.createElement('span');
        chip.className = hit ? 'insp-chip hit' : 'insp-chip miss';
        chip.textContent = lbl;
        chipRow.appendChild(chip);
      });
      previewWrap.appendChild(chipRow);
      builderInspectorEl.appendChild(previewWrap);
    }

    const acts = document.createElement('div');
    acts.className = 'insp-actions';
    const rotBtn = document.createElement('button');
    rotBtn.type = 'button'; rotBtn.className = 'hud-btn';
    rotBtn.textContent = '↻ Rotate 90°';
    rotBtn.addEventListener('click', () => {
      tile.dir = (tile.dir + 1) % 4;
      tile.group.rotation.y = DIRS[tile.dir].rotY;
      if (tile.label) t_lbl(tile);
      sfxMuxClick();
      renderInspector();
    });
    acts.appendChild(rotBtn);

    const MIRROR_PAIR = { tdivert: 'tdivert_r', tdivert_r: 'tdivert', corner: 'corner_r', corner_r: 'corner', bridge_l: 'bridge_r', bridge_r: 'bridge_l' };
    if (MIRROR_PAIR[tile.type]) {
      const mirBtn = document.createElement('button');
      mirBtn.type = 'button'; mirBtn.className = 'hud-btn';
      mirBtn.textContent = '⇄ Mirror [F]';
      mirBtn.addEventListener('click', () => {
        tile.type = MIRROR_PAIR[tile.type];
        scene.remove(tile.group);
        const newG = buildTileGeometryGroup(tile.type, false, true);
        newG.position.copy(tile.pos);
        newG.rotation.y = DIRS[tile.dir].rotY;
        scene.add(newG);
        tile.group = newG;
        if (tile.label) t_lbl(tile);
        sfxMuxClick();
        renderInspector();
      });
      acts.appendChild(mirBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button'; delBtn.className = 'hud-btn';
    delBtn.textContent = '✕ Remove';
    delBtn.addEventListener('click', () => {
      removeGridTile(tile.col, tile.row, tile.upper ? 'upper' : 'ground');
      buildMode.inspectedCell = null;
      sfxMuxClick();
      renderInspector();
    });
    acts.appendChild(delBtn);
    builderInspectorEl.appendChild(acts);
  }

  function getPartIconSVG(type) {
    const bg = '<rect x="2" y="2" width="60" height="60" rx="10" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>';
    switch (type) {
      case 'straight':
        return `<svg viewBox="0 0 64 64">${bg}<rect x="8" y="20" width="48" height="24" rx="4" fill="#38bdf8"/><rect x="8" y="24" width="48" height="16" fill="#1e293b"/><polyline points="42,26 35,32 42,38" fill="none" stroke="#67e8f9" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="26,26 19,32 26,38" fill="none" stroke="#67e8f9" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      case 'cross':
        return `<svg viewBox="0 0 64 64">${bg}<rect x="6" y="21" width="52" height="22" rx="3" fill="#0ea5e9"/><rect x="21" y="6" width="22" height="52" rx="3" fill="#0ea5e9"/><rect x="6" y="25" width="52" height="14" fill="#1e293b"/><rect x="25" y="6" width="14" height="52" fill="#1e293b"/><circle cx="32" cy="32" r="5" fill="#38bdf8"/><polyline points="17,27 11,32 17,37" fill="none" stroke="#fde047" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><polyline points="27,17 32,11 37,17" fill="none" stroke="#67e8f9" stroke-width="2.5" stroke-linecap="round"/><polyline points="27,47 32,53 37,47" fill="none" stroke="#67e8f9" stroke-width="2.5" stroke-linecap="round"/></svg>`;
      case 'corner':
        return `<svg viewBox="0 0 64 64">${bg}<path d="M56,20 H20 V56 H44 V44 H56 Z" fill="#60a5fa"/><path d="M56,24 H24 V56 H40 V40 H56 Z" fill="#1e293b"/><polyline points="48,28 42,32 48,36" fill="none" stroke="#67e8f9" stroke-width="3" stroke-linecap="round"/><polyline points="27,45 32,52 37,45" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      case 'corner_r':
        return `<svg viewBox="0 0 64 64">${bg}<path d="M56,44 H20 V8 H44 V20 H56 Z" fill="#818cf8"/><path d="M56,40 H24 V8 H40 V24 H56 Z" fill="#1e293b"/><polyline points="48,28 42,32 48,36" fill="none" stroke="#67e8f9" stroke-width="3" stroke-linecap="round"/><polyline points="27,19 32,12 37,19" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      case 'uturn':
        return `<svg viewBox="0 0 64 64">${bg}<path d="M54,44 H22 A12,12 0 0,1 22,20 H54" fill="none" stroke="#c084fc" stroke-width="14" stroke-linecap="round"/><path d="M54,44 H22 A12,12 0 0,1 22,20 H54" fill="none" stroke="#1e293b" stroke-width="8" stroke-linecap="round"/><polyline points="46,15 53,20 46,25" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      case 'ramp_up':
        return `<svg viewBox="0 0 64 64">${bg}<line x1="12" y1="50" x2="12" y2="24" stroke="#64748b" stroke-width="4"/><polygon points="8,24 56,44 56,52 8,32" fill="#fbbf24"/><polyline points="40,34 26,28" stroke="#fef08a" stroke-width="4" stroke-linecap="round"/><polyline points="31,24 23,27 27,34" fill="none" stroke="#fef08a" stroke-width="3" stroke-linecap="round"/></svg>`;
      case 'ramp_down':
        return `<svg viewBox="0 0 64 64">${bg}<line x1="52" y1="50" x2="52" y2="24" stroke="#64748b" stroke-width="4"/><polygon points="56,24 8,44 8,52 56,32" fill="#f97316"/><polyline points="40,32 24,38" stroke="#fef08a" stroke-width="4" stroke-linecap="round"/><polyline points="28,31 21,39 30,41" fill="none" stroke="#fef08a" stroke-width="3" stroke-linecap="round"/></svg>`;
      case 'bridge':
        return `<svg viewBox="0 0 64 64">${bg}<rect x="26" y="6" width="12" height="52" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4,3"/><circle cx="10" cy="10" r="3" fill="#94a3b8"/><circle cx="54" cy="10" r="3" fill="#94a3b8"/><circle cx="10" cy="54" r="3" fill="#94a3b8"/><circle cx="54" cy="54" r="3" fill="#94a3b8"/><rect x="6" y="21" width="52" height="22" rx="4" fill="#f59e0b"/><rect x="6" y="25" width="52" height="14" fill="#1e293b"/><polyline points="38,27 31,32 38,37" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="23,27 16,32 23,37" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      case 'bridge_l':
        return `<svg viewBox="0 0 64 64">${bg}<circle cx="10" cy="10" r="3" fill="#94a3b8"/><circle cx="54" cy="10" r="3" fill="#94a3b8"/><circle cx="10" cy="54" r="3" fill="#94a3b8"/><circle cx="54" cy="54" r="3" fill="#94a3b8"/><path d="M56,20 H20 V56 H44 V44 H56 Z" fill="#eab308"/><path d="M56,24 H24 V56 H40 V40 H56 Z" fill="#1e293b"/><polyline points="27,45 32,52 37,45" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      case 'bridge_r':
        return `<svg viewBox="0 0 64 64">${bg}<circle cx="10" cy="10" r="3" fill="#94a3b8"/><circle cx="54" cy="10" r="3" fill="#94a3b8"/><circle cx="10" cy="54" r="3" fill="#94a3b8"/><circle cx="54" cy="54" r="3" fill="#94a3b8"/><path d="M56,44 H20 V8 H44 V20 H56 Z" fill="#d97706"/><path d="M56,40 H24 V8 H40 V24 H56 Z" fill="#1e293b"/><polyline points="27,19 32,12 37,19" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      case 'tdivert_r':
        return `<svg viewBox="0 0 64 64">${bg}<rect x="6" y="26" width="52" height="22" rx="3" fill="#2dd4bf"/><rect x="22" y="6" width="20" height="24" rx="3" fill="#2dd4bf"/><rect x="6" y="30" width="52" height="14" fill="#1e293b"/><rect x="26" y="6" width="12" height="24" fill="#1e293b"/><rect x="28" y="22" width="8" height="30" rx="2" fill="#5eead4" opacity="0.85"/><polyline points="27,16 32,9 37,16" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="17,33 11,37 17,41" fill="none" stroke="#67e8f9" stroke-width="3" stroke-linecap="round"/></svg>`;
      case 'tdivert':
        return `<svg viewBox="0 0 64 64">${bg}<rect x="6" y="16" width="52" height="22" rx="3" fill="#14b8a6"/><rect x="22" y="34" width="20" height="24" rx="3" fill="#14b8a6"/><rect x="6" y="20" width="52" height="14" fill="#1e293b"/><rect x="26" y="34" width="12" height="24" fill="#1e293b"/><rect x="28" y="12" width="8" height="30" rx="2" fill="#5eead4" opacity="0.85"/><polyline points="27,48 32,55 37,48" fill="none" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="17,23 11,27 17,31" fill="none" stroke="#67e8f9" stroke-width="3" stroke-linecap="round"/></svg>`;
      case 'minion':
        return `<svg viewBox="0 0 64 64">${bg}<line x1="32" y1="8" x2="32" y2="16" stroke="#38bdf8" stroke-width="3"/><circle cx="32" cy="8" r="3" fill="#fef08a"/><rect x="19" y="16" width="26" height="18" rx="6" fill="#34d399"/><circle cx="27" cy="25" r="3" fill="#0f172a"/><circle cx="37" cy="25" r="3" fill="#0f172a"/><rect x="22" y="36" width="20" height="18" rx="4" fill="#14b8a6"/></svg>`;
      case 'yard_forklift':
        return `<svg viewBox="0 0 64 64">${bg}<rect x="24" y="26" width="24" height="18" rx="4" fill="#facc15"/><rect x="28" y="16" width="16" height="12" rx="2" fill="#38bdf8"/><rect x="18" y="14" width="4" height="34" fill="#94a3b8"/><rect x="8" y="42" width="14" height="4" fill="#e2e8f0"/><circle cx="28" cy="48" r="6" fill="#334155"/><circle cx="44" cy="48" r="6" fill="#334155"/></svg>`;
      case 'yard_drone':
        return `<svg viewBox="0 0 64 64">${bg}<line x1="14" y1="18" x2="50" y2="46" stroke="#94a3b8" stroke-width="3.5"/><line x1="50" y1="18" x2="14" y2="46" stroke="#94a3b8" stroke-width="3.5"/><circle cx="14" cy="18" r="7" fill="none" stroke="#38bdf8" stroke-width="2.5"/><circle cx="50" cy="18" r="7" fill="none" stroke="#38bdf8" stroke-width="2.5"/><circle cx="14" cy="46" r="7" fill="none" stroke="#38bdf8" stroke-width="2.5"/><circle cx="50" cy="46" r="7" fill="none" stroke="#38bdf8" stroke-width="2.5"/><rect x="24" y="24" width="16" height="16" rx="5" fill="#38bdf8"/></svg>`;
      default:
        return `<svg viewBox="0 0 64 64">${bg}</svg>`;
    }
  }

  function renderBuilderUI() {
    if (!shopGridEl) return;
    updateRotateBtn();
    shopGridEl.replaceChildren();
    MODULE_SHOP_DEFS.forEach((item) => {
      const isWorker = item.type === 'minion' || item.type === 'yard_forklift' || item.type === 'yard_drone';
      const curCount = item.type === 'minion' ? reclaim.minions.length
        : item.type === 'yard_forklift' ? reclaim.forklifts.length
        : item.type === 'yard_drone' ? reclaim.drones.length : 0;
      const capCount = item.type === 'minion' ? MAX_YARD_MINIONS
        : item.type === 'yard_forklift' ? MAX_YARD_FORKLIFTS
        : item.type === 'yard_drone' ? MAX_YARD_DRONES : 0;
      const atCap = isWorker && curCount >= capCount;

      const card = document.createElement('button');
      card.type = 'button';
      card.title = `${item.name} — ${item.desc}`;
      card.className = 'shop-item' + (buildMode.tool === item.type ? ' selected' : '') + (atCap ? ' at-cap' : '');
      const extra = isWorker ? ` (${curCount}/${capCount})` : '';
      const priceTxt = atCap ? 'MAX' : (item.cost === 0 ? 'FREE' : `$${(item.cost / 1000).toFixed(0)}k`);
      card.innerHTML = `<div class="shop-icon">${getPartIconSVG(item.type)}</div><strong>${item.name}${extra}</strong><div class="shop-price">${priceTxt}</div>`;
      if (item.type === 'minion') {
        card.addEventListener('click', () => hireReclaimMinion(false));
      } else if (item.type === 'yard_forklift') {
        card.addEventListener('click', () => hireReclaimForklift(false));
      } else if (item.type === 'yard_drone') {
        card.addEventListener('click', () => hireReclaimDrone(false));
      } else {
        card.addEventListener('click', () => {
          buildMode.tool = item.type;
          renderBuilderUI();
          updateBuildGhost();
        });
      }
      if (isWorker) {
        const wrap = document.createElement('div');
        wrap.className = 'shop-worker-wrap';
        wrap.appendChild(card);
        if (curCount > 0) {
          const delW = document.createElement('button');
          delW.type = 'button';
          delW.className = 'worker-del-btn';
          delW.textContent = '− Remove';
          delW.addEventListener('click', () => {
            if (item.type === 'minion') removeReclaimMinion(false);
            else if (item.type === 'yard_forklift') removeReclaimForklift(false);
            else removeReclaimDrone(false);
          });
          wrap.appendChild(delW);
        }
        shopGridEl.appendChild(wrap);
      } else {
        shopGridEl.appendChild(card);
      }
    });
    renderInspector();
  }

  function setBuildMode(active) {
    buildMode.active = !!active;
    if (buildHudEl) buildHudEl.hidden = !buildMode.active;
    if (buildMode.gridGroup) buildMode.gridGroup.visible = buildMode.active;
    if (!buildMode.active) {
      buildMode.dragging = false;
      buildMode.hoverCell = null;
      if (buildMode.ghostGroup) buildMode.ghostGroup.visible = false;
      if (btnYardShop) btnYardShop.textContent = '🏗️ BUILD MODE';
    } else {
      buildMode.camTarget.set(bonusIsland.cx - 1.5, 0, bonusIsland.cz);
      buildMode.zoom = Math.max(buildMode.zoom || 2.55, 2.35);
      if (btnYardShop) btnYardShop.textContent = '✕ EXIT BUILD';
      renderBuilderUI();
      updateBuildGhost();
    }
  }
  if (btnZoomOut) btnZoomOut.addEventListener('click', () => { buildMode.zoom = Math.min(4.6, buildMode.zoom + 0.35); });
  if (btnZoomIn)  btnZoomIn.addEventListener('click',  () => { buildMode.zoom = Math.max(0.95, buildMode.zoom - 0.35); });
  if (btnZoomFit) btnZoomFit.addEventListener('click', () => { buildMode.zoom = 3.35; buildMode.camTarget.set(bonusIsland.cx - 1.5, 0, bonusIsland.cz); });

  function openYardShop() {
    if (!buildMode.active) setBuildMode(true);
  }

  if (btnRotateTool) {
    btnRotateTool.addEventListener('click', () => {
      buildMode.dir = (buildMode.dir + 1) % 4;
      buildMode.manualDir = true;
      updateRotateBtn();
      updateBuildGhost();
      if (buildMode.inspectedCell) {
        const inspK = gridKey(buildMode.inspectedCell.col, buildMode.inspectedCell.row);
        const t = (buildMode.inspectedCell.layer === 'upper' ? reclaim.upperTiles.get(inspK) : reclaim.gridTiles.get(inspK)) || reclaim.gridTiles.get(inspK) || reclaim.upperTiles.get(inspK);
        if (t) {
          t.dir = (t.dir + 1) % 4;
          t.group.rotation.y = DIRS[t.dir].rotY;
          if (t.label) t_lbl(t);
          renderInspector();
          saveSortingYardMap();
          coopSend({ kind: 'tile_update', col: t.col, row: t.row, layer: t.upper ? 'upper' : 'ground', type: t.type, dir: t.dir, rule: t.rule ? { op: t.rule.op, param: t.rule.param } : null });
        }
      }
      sfxMuxClick();
    });
  }
  if (btnInspectTool) {
    btnInspectTool.addEventListener('click', () => {
      buildMode.tool = buildMode.tool === 'inspect' ? 'straight' : 'inspect';
      renderBuilderUI();
      updateBuildGhost();
      sfxMuxClick();
    });
  }
  if (btnDemolishTool) {
    btnDemolishTool.addEventListener('click', () => {
      buildMode.tool = buildMode.tool === 'demolish' ? 'straight' : 'demolish';
      renderBuilderUI();
      updateBuildGhost();
    });
  }
  if (btnYardShop) btnYardShop.addEventListener('click', () => setBuildMode(!buildMode.active));
  if (btnCloseShop) btnCloseShop.addEventListener('click', () => setBuildMode(false));
  if (btnClearLine) {
    btnClearLine.addEventListener('click', () => {
      Array.from(reclaim.upperTiles.keys()).forEach((k) => {
        const [c, r] = k.split(',').map(Number);
        removeGridTile(c, r, 'upper');
      });
      Array.from(reclaim.gridTiles.keys()).forEach((k) => {
        const [c, r] = k.split(',').map(Number);
        removeGridTile(c, r, 'ground');
      });
      saveSortingYardMap();
      coopSend({ kind: 'yard_clear' });
      buildMode.inspectedCell = null;
      sfxMuxClick();
      renderBuilderUI();
      updateBuildGhost();
    });
  }

  /* =========================================================================
     HUD, TOP PER-BLOCK QUOTA BAR, CONTRACTS, GOALS & MODALS
     ========================================================================= */
  const cashEl = document.getElementById('cash-val');
  const stackEl = document.getElementById('stack-val');
  const logCountEl = document.getElementById('log-count');
  const goalTextEl = document.getElementById('goal-text');
  const hintPillEl = document.getElementById('hint-pill');
  const stageBadgeEl = document.getElementById('stage-badge');
  const stageNameEl = document.getElementById('stage-name');
  const multValEl = document.getElementById('mult-val');
  const xpBarFillEl = document.getElementById('xp-bar-fill');
  const comboPillEl = document.getElementById('combo-pill');
  const quotaBarEl = document.getElementById('quota-bar');

  function renderQuotaBar() {
    if (!quotaBarEl) return;
    const isl = currentIsland();
    quotaBarEl.replaceChildren();

    isl.contracts.forEach((c, idx) => {
      const isDone = isl.mastered || idx < isl.contractIdx;
      const isActive = !isl.mastered && idx === isl.contractIdx;
      const primaryKind = c.accept[0];
      const def = BIT_DEF[primaryKind] || BIT_DEF['1'];

      const chip = document.createElement('div');
      chip.className = 'quota-chip' + (isDone ? ' done' : isActive ? ' active' : ' upcoming');
      if (isActive) chip.style.borderColor = def.hex;

      const swatch = document.createElement('span');
      swatch.className = 'quota-swatch' + (def.glow >= 0.6 ? ' glow' : '');
      swatch.style.backgroundImage = stripesGradientCSS(primaryKind);
      swatch.textContent = def.label;

      const countSpan = document.createElement('span');
      countSpan.className = 'quota-count';
      if (isDone) {
        countSpan.textContent = `${c.qty}/${c.qty} ✓`;
      } else if (isActive) {
        countSpan.textContent = `${isl.contractProg}/${c.qty}`;
      } else {
        countSpan.textContent = `0/${c.qty}`;
      }

      chip.appendChild(swatch);
      chip.appendChild(countSpan);

      if (isActive) {
        const carried = player.stack.filter((it) => c.accept.includes(it.kind)).length;
        if (carried > 0) {
          const carrySpan = document.createElement('span');
          carrySpan.className = 'quota-carry';
          carrySpan.textContent = `(+${carried})`;
          chip.appendChild(carrySpan);
        }
      }
      quotaBarEl.appendChild(chip);
    });
  }

  const cashBundles = [];
  const buildBursts = [];
  const slamAnims = [];
  const clawGantries = [];
  const billGeo = new THREE.BoxGeometry(0.68, 0.2, 0.38);
  const billMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x15803d, emissiveIntensity: 0.28, roughness: 0.35 });
  const billBandGeo = new THREE.BoxGeometry(0.18, 0.22, 0.4);
  const billBandMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 });

  function createCashBundleMesh() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(billGeo, billMat);
    const band = new THREE.Mesh(billBandGeo, billBandMat);
    g.add(body, band);
    return g;
  }

  function clampToNearestIsland(x, z, baseY = 0) {
    let best = null;
    let bestD = Infinity;
    for (const isl of ISLANDS) {
      if (isl.disabled || !isl.unlocked) continue;
      if (Math.abs((isl.y || 0) - baseY) > 4.0) continue;
      const d = Math.hypot(x - isl.cx, z - isl.cz);
      if (d < bestD) { bestD = d; best = isl; }
    }
    if (!best) return { x, z, y: baseY };
    const pad = 1.6;
    return {
      x: Math.max(best.cx - best.w * 0.5 + pad, Math.min(best.cx + best.w * 0.5 - pad, x)),
      z: Math.max(best.cz - best.d * 0.5 + pad, Math.min(best.cz + best.d * 0.5 - pad, z)),
      y: best.y || 0,
    };
  }

  function spawnCashPileBundle(originPos, amount) {
    // Stack neatly in a 3x3 physical green cash pile clamped inside the owning island & matching its Y elevation
    const rawY = originPos.y || 0;
    const clampedBase = clampToNearestIsland(originPos.x + 2.4, originPos.z - 1.0, rawY);
    const pileBaseX = clampedBase.x;
    const pileBaseZ = clampedBase.z;
    const baseY = clampedBase.y;
    const nearbyCount = cashBundles.filter((b) => !b.vacuuming && Math.abs((b.pos.y || 0) - baseY) < 3.0 && Math.hypot(b.pos.x - pileBaseX, b.pos.z - pileBaseZ) < 2.8).length;
    const col = nearbyCount % 3;
    const row = Math.floor(nearbyCount / 3) % 3;
    const layer = Math.floor(nearbyCount / 9);
    const clampedCell = clampToNearestIsland(pileBaseX + (col - 1) * 0.72, pileBaseZ + (row - 1) * 0.44, baseY);
    const tx = clampedCell.x;
    const tz = clampedCell.z;
    const ty = baseY + 0.14 + layer * 0.22;

    const mesh = createCashBundleMesh();
    mesh.position.set(originPos.x, baseY + 0.5, originPos.z);
    scene.add(mesh);
    const entry = {
      mesh,
      value: amount,
      pos: new THREE.Vector3(tx, ty, tz),
      age: 0,
      ready: false,
      vacuuming: false,
      vacT: 0,
      vacStart: new THREE.Vector3(),
    };
    cashBundles.push(entry);
    launchFlyItem(mesh, new THREE.Vector3(originPos.x, baseY + 1.1, originPos.z), new THREE.Vector3(tx, ty, tz), 0.24, 1.5, () => {
      mesh.position.set(tx, ty, tz);
      mesh.rotation.set(0, (Math.random() - 0.5) * 0.14, 0);
      entry.ready = true;
    });
  }

  function spawnBuildBurst(pos) {
    const g = new THREE.Group();
    g.position.set(pos.x, 0.05, pos.z);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 2.25, 11.5, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
    );
    pillar.position.y = 5.75;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 2.1, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    const sparks = [];
    const sparkGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Mesh(sparkGeo, sparkMat);
      const ang = (i / 8) * Math.PI * 2;
      sp.userData = { vx: Math.cos(ang) * 4.5, vy: 6.5 + Math.random() * 3.5, vz: Math.sin(ang) * 4.5 };
      sp.position.set(Math.cos(ang) * 0.8, 0.6, Math.sin(ang) * 0.8);
      g.add(sp);
      sparks.push(sp);
    }
    g.add(pillar, ring);
    scene.add(g);
    buildBursts.push({ group: g, pillar, ring, sparks, t: 0, dur: 0.68 });

    // Slam-in squash-and-stretch bounce on newly unlocked machines near this pad
    machines.forEach((m) => {
      if (m.unlocked && m.model && m.model.group && dist2D(m.pos, pos) < 8.5) {
        slamAnims.push({ obj: m.model.group, baseY: m.model.group.position.y, t: 0, dur: 0.42 });
      }
    });
  }

  function createOverheadClawGantry(x, z, slabColor = 0x38bdf8) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.5 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
    // Twin A-frame uprights + top beam spanning water edge to spawner
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.2, 0.45), frameMat);
    legL.position.set(-4.2, 3.6, 0); legL.castShadow = true;
    const legR = legL.clone(); legR.position.set(3.2, 3.6, 0);
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.55, 0.65), frameMat);
    topBeam.position.set(-0.5, 7.2, 0);
    const trolley = new THREE.Group();
    trolley.position.set(-3.2, 6.8, 0);
    const cart = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.9), darkMat);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), darkMat);
    cable.position.y = -1.2;
    const clawHead = new THREE.Group();
    clawHead.position.y = -2.4;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.4, 8), frameMat);
    const jawL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.42), darkMat);
    jawL.position.set(-0.48, -0.42, 0); jawL.rotation.z = 0.22;
    const jawR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.42), darkMat);
    jawR.position.set(0.48, -0.42, 0); jawR.rotation.z = -0.22;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.55, 0.82),
      new THREE.MeshStandardMaterial({ color: slabColor, emissive: slabColor, emissiveIntensity: 0.45, roughness: 0.25 })
    );
    slab.position.y = -0.62;
    clawHead.add(hub, jawL, jawR, slab);
    trolley.add(cart, cable, clawHead);
    g.add(legL, legR, topBeam, trolley);
    scene.add(g);
    clawGantries.push({ group: g, trolley, cable, clawHead, jawL, jawR, slab, t: Math.random() * 6 });
  }

  // Bonus LVL 10 now uses its own full-span functional Spoil-to-Pile Overhead Grab-Arm Gantry Crane.

  function addCash(rawAmount, worldPos, isScrap = false, fromRemote = false) {
    if (isScrap) {
      state.cash += rawAmount;
      state.totalEarned += rawAmount;
      if (!fromRemote && coop.room) coopSend({ kind: 'cash_delta', delta: rawAmount });
      sfxScrap(worldPos);
      updateHUD();
      return;
    }
    state.comboCount = Math.min(8, state.comboCount + 1);
    state.comboTimer = 2.2;
    const comboMult = 1 + (state.comboCount >= 3 ? (state.comboCount - 2) * 0.08 : 0);
    const goldMult = (typeof getGoldContactsBonus === 'function') ? (1 + getGoldContactsBonus()) : 1;
    const earned = Math.max(1, Math.round(rawAmount * globalMult() * comboMult * goldMult));
    const nearPlayer = worldPos && player && player.pos && dist2D(worldPos, player.pos) < 26;
    if (nearPlayer && cashBundles.length < 36) {
      spawnCashPileBundle(worldPos, earned);
      sfxCoin(state.comboCount, worldPos);
      return;
    }
    state.cash += earned;
    state.totalEarned += earned;
    if (!fromRemote && coop.room) coopSend({ kind: 'cash_delta', delta: earned });
    sfxCoin(state.comboCount, worldPos);
    spawnFloatText(worldPos, `+$${earned.toLocaleString()}`, comboMult > 1.15 ? '#fb923c' : '#fde047');
    if (!fromRemote && dronePenalty && dronePenalty.active && typeof creditDronePenaltyWork === 'function') creditDronePenaltyWork(300);
    updateHUD();
  }

  function recordShippedCargo(kind, isScrap = false) {
    if (state.shippingLog.length < 1024) state.shippingLog.push(kind);
    if (isScrap) state.scrapShipped += 1;
  }

  const trophyPillEl = document.getElementById('trophy-pill');
  const victoryBackdropEl = document.getElementById('victory-backdrop');
  const victoryStatsEl = document.getElementById('victory-stats');
  const btnCloseVictory = document.getElementById('btn-close-victory');
  const btnEnterBonus = document.getElementById('btn-enter-bonus');

  function openVictoryModal() {
    if (!victoryBackdropEl) return;
    if (victoryStatsEl) {
      const totalShipped = Object.values(state.shipped).reduce((a, b) => a + b, 0) + state.scrapShipped;
      victoryStatsEl.innerHTML =
        `<div class="victory-stat"><span>TOTAL EARNED</span><strong>$${Math.floor(state.totalEarned).toLocaleString()}</strong></div>` +
        `<div class="victory-stat"><span>CARGO SHIPPED</span><strong>${totalShipped.toLocaleString()} items</strong></div>` +
        `<div class="victory-stat"><span>SCRAP TO SORT</span><strong>${state.scrapShipped.toLocaleString()} scrap</strong></div>` +
        `<div class="victory-stat"><span>LOGIC RULES</span><strong>${state.discovered.size}/${LOGIC_RULES.length}</strong></div>`;
    }
    victoryBackdropEl.classList.add('open');
  }

  function triggerGameCompleted() {
    if (trophyPillEl) trophyPillEl.hidden = false;
    if (state.gameCompleted) return;
    state.gameCompleted = true;
    sfxBridgeOpen();
    setTimeout(() => sfxSimdBlast(), 420);
    openVictoryModal();
    saveGameStateBPN1();
  }

  if (trophyPillEl) trophyPillEl.addEventListener('click', openVictoryModal);
  if (btnCloseVictory) btnCloseVictory.addEventListener('click', () => victoryBackdropEl.classList.remove('open'));
  if (btnEnterBonus) {
    btnEnterBonus.addEventListener('click', () => {
      victoryBackdropEl.classList.remove('open');
      if (!ISLANDS[9].unlocked) {
        const bp = unlockPads.find((u) => u.id === 'bridge910');
        if (bp && !bp.done) { bp.paid = bp.cost; bp.done = true; setPadVisibility(bp, false); bp.onUnlock(); }
      }
      debugTeleportToIsland(10);
    });
  }

  function deliverToDock(dock, kind, fromRemote = false) {
    const isl = ISLANDS[dock.islandId];
    const contract = getActiveContract(dock.islandId);
    const popPos = new THREE.Vector3(dock.pos.x, 2.2, dock.pos.z);
    if (!fromRemote && coop.room) {
      const dIsl = ISLANDS[dock.islandId];
      coopSend({
        kind: 'dock_deliver',
        islandId: dock.islandId,
        itemKind: kind,
        ci: dIsl ? (dIsl.contractIdx | 0) : 0,
        cp: dIsl ? (dIsl.contractProg | 0) : 0,
        mastered: !!(dIsl && dIsl.mastered),
      });
    }

    if (contract) {
      if (contract.accept.includes(kind)) {
        state.shipped[kind] = (state.shipped[kind] || 0) + 1;
        recordShippedCargo(kind, false);
        addCash(contract.pay, popPos, false, fromRemote);
        isl.contractProg += 1;
        // Stack a physical cargo crate inside the docked vehicle!
        const veh = dock.model && dock.model.vehicle;
        if (veh && veh.state === 'docked') {
          const ci = veh.cargoMeshes.length;
          const col = ci % veh.cols;
          const row = Math.floor(ci / veh.cols) % veh.rows;
          const layer = Math.floor(ci / (veh.cols * veh.rows));
          const cm = createBitMesh(kind);
          cm.scale.multiplyScalar(0.75);
          cm.position.set(
            veh.bayBase.x + (col - (veh.cols - 1) / 2) * veh.slotStep,
            veh.bayBase.y + layer * 0.62,
            veh.bayBase.z + (row - (veh.rows - 1) / 2) * veh.slotStep
          );
          veh.cargoBay.add(cm);
          veh.cargoMeshes.push(cm);
        }
        if (isl.contractProg >= contract.qty) {
          if (veh && veh.state === 'docked') {
            veh.state = 'departing';
            veh.animT = 0;
            sfxLaunch(dock.pos);
            spawnFloatText(new THREE.Vector3(dock.pos.x, 3.6, dock.pos.z + 3.5), `${VEHICLE_LABELS[dock.vehicleType] || 'CARGO'} DEPARTING!`, '#38bdf8');
          }
          isl.contractIdx += 1;
          isl.contractProg = 0;
          sfxContractDone(dock.pos);
          if (isl.contractIdx >= isl.contracts.length) {
            isl.mastered = true;
            const brPad = unlockPads.find((u) => u.requiresMastery === isl.id);
            if (brPad && !brPad.done) {
              brPad.label.sNode.textContent = `$${Math.max(0, brPad.cost - brPad.paid).toLocaleString()}`;
            }
            spawnFloatText(new THREE.Vector3(dock.pos.x, 3.0, dock.pos.z), `${isl.name} MASTERED! BRIDGE READY!`, '#34d399');
          } else {
            const nextC = isl.contracts[isl.contractIdx];
            spawnFloatText(new THREE.Vector3(dock.pos.x, 3.0, dock.pos.z), `ORDER DONE! NEXT: ${nextC.short}`, '#34d399');
          }
        }
        refreshDockLabels();
        refreshSkillPadLabels();
        updateGoal();
        updateHUD();
      } else {
        recordShippedCargo(kind, true);
        addCash(1, popPos, true);
        spawnFloatText(popPos, `SCRAP +$1 (NEED ${contract.short}!)`, '#f87171');
      }
      return;
    }

    if (isl.postAccept.includes(kind)) {
      state.shipped[kind] = (state.shipped[kind] || 0) + 1;
      recordShippedCargo(kind, false);
      addCash(BIT_DEF[kind].value, popPos, false, fromRemote);
      const veh = dock.model && dock.model.vehicle;
      if (veh && veh.state === 'docked') {
        const ci = veh.cargoMeshes.length;
        const col = ci % veh.cols;
        const row = Math.floor(ci / veh.cols) % veh.rows;
        const layer = Math.floor(ci / (veh.cols * veh.rows));
        const cm = createBitMesh(kind);
        cm.scale.multiplyScalar(0.75);
        cm.position.set(
          veh.bayBase.x + (col - (veh.cols - 1) / 2) * veh.slotStep,
          veh.bayBase.y + layer * 0.62,
          veh.bayBase.z + (row - (veh.rows - 1) / 2) * veh.slotStep
        );
        veh.cargoBay.add(cm);
        veh.cargoMeshes.push(cm);
        const fullCap = Math.max(4, Math.min(10, (veh.cols || 2) * (veh.rows || 2) * 2));
        if (veh.cargoMeshes.length >= fullCap) {
          veh.state = 'departing';
          veh.animT = 0;
          sfxLaunch(dock.pos);
          spawnFloatText(new THREE.Vector3(dock.pos.x, (dock.pos.y || 0) + 3.6, dock.pos.z + 3.5), `${VEHICLE_LABELS[dock.vehicleType] || 'CARGO'} DEPARTING!`, '#38bdf8');
          refreshDockLabels();
        }
      }
      refreshSkillPadLabels();
    } else {
      recordShippedCargo(kind, true);
      addCash(1, popPos, true, fromRemote);
      spawnFloatText(popPos, 'RAW SCRAP +$1 (CRAFT FIRST!)', '#94a3b8');
    }
  }

  function updateHUD() {
    cashEl.textContent = Math.floor(state.cash).toLocaleString();
    const sw = stackWeight(player); const spdM = footCarrySpeedMult(); stackEl.textContent = (!mech.piloted && spdM < 0.85) ? `${sw} / ${activeCapacity()} HEAVY` : `${sw} / ${activeCapacity()}`;
    logCountEl.textContent = `${state.discovered.size}/${LOGIC_RULES.length}`;

    const isl = currentIsland();
    stageBadgeEl.textContent = isl.badge;
    stageNameEl.textContent = titan.piloted ? `${isl.name} [TITAN]` : stacker.piloted ? `${isl.name} [STACKER]` : (reclaim.loader && reclaim.loader.piloted) ? `${isl.name} [LOADER]` : (reclaim.dozer && reclaim.dozer.piloted) ? `${isl.name} [DOZER]` : mech.piloted ? `${isl.name} [MECH]` : isl.name;
    if (btnYardShop) btnYardShop.hidden = !ISLANDS[9].unlocked;
    const m = globalMult();
    multValEl.textContent = `×${m % 1 === 0 ? m.toFixed(1) : m.toFixed(2)}`;

    const totalOrders = isl.contracts.length;
    const pct = isl.mastered
      ? 100
      : ((isl.contractIdx + isl.contractProg / Math.max(1, isl.contracts[isl.contractIdx].qty)) / totalOrders) * 100;
    xpBarFillEl.style.width = `${Math.min(100, pct).toFixed(1)}%`;

    if (state.comboCount >= 3 && state.comboTimer > 0) {
      const cm = (1 + (state.comboCount - 2) * 0.08).toFixed(1);
      comboPillEl.textContent = `FEVER ×${cm}`;
      comboPillEl.classList.add('active');
    } else {
      comboPillEl.classList.remove('active');
    }

    renderQuotaBar();
  }

  function updateGoal() {
    const isl = currentIsland();
    const c = getActiveContract(isl.id);
    if (c) {
      goalTextEl.textContent = `${c.title} (${isl.contractProg}/${c.qty}) — ${c.hint}`;
      return;
    }
    const activeIdx = ACTIVE_LEVEL_IDS.indexOf(isl.id);
    const nextActiveId = (activeIdx >= 0 && activeIdx + 1 < ACTIVE_LEVEL_IDS.length) ? ACTIVE_LEVEL_IDS[activeIdx + 1] : -1;
    if (nextActiveId >= 0 && ISLANDS[nextActiveId] && !ISLANDS[nextActiveId].unlocked) {
      const nextIsl = ISLANDS[nextActiveId];
      const brPad = unlockPads.find((u) => u.requiresMastery === isl.id);
      const rem = brPad ? Math.max(0, brPad.cost - brPad.paid) : 0;
      goalTextEl.textContent = `${isl.badge} Mastered! Fund Bridge ($${rem.toLocaleString()}) → ${nextIsl.badge} ${nextIsl.name} (${nextIsl.tierTag})!`;
    } else if (isl.id === 7 && !mech.unlocked) {
      goalTextEl.textContent = 'Build the MK-IV SIMD Mech Suit ($24,000) to pilot it!';
    } else if (isl.isAgrarian) {
      goalTextEl.textContent = `🌾 ${isl.badge} ${isl.name} Mastered! Upgrade Huts, Plow/Beast & Husbandry in 🌾 Agrarian or cross to the next village!`;
    } else {
      goalTextEl.textContent = '★ BIT FACTORY & AGRARIAN GRANDMASTER! ALL 16 LEVELS COMPLETE! ★';
    }
  }

  function recordRule(ruleId, worldPos, labelText, color) {
    const isNew = !state.discovered.has(ruleId);
    state.discovered.add(ruleId);
    spawnFloatText(worldPos, isNew ? `LEARNED! ${labelText}` : labelText, color);
    updateHUD();
  }

  function renderLogicModal() {
    const grid = document.getElementById('gate-grid');
    grid.replaceChildren();
    ['LOGIC GATES', 'BINARY MATH', 'CPU HARDWARE'].forEach((gName) => {
      const card = document.createElement('div');
      card.className = 'gate-card';
      const h3 = document.createElement('h3');
      const rows = LOGIC_RULES.filter((r) => r.gate === gName);
      const foundCount = rows.filter((r) => state.discovered.has(r.id)).length;
      const tSpan = document.createElement('span'); tSpan.textContent = gName;
      const cSpan = document.createElement('span'); cSpan.textContent = `${foundCount}/${rows.length}`;
      h3.appendChild(tSpan); h3.appendChild(cSpan);
      card.appendChild(h3);
      rows.forEach((r) => {
        const found = state.discovered.has(r.id);
        const row = document.createElement('div');
        row.className = 'tt-row' + (found ? ' found' : '');
        const eSpan = document.createElement('span'); eSpan.textContent = found ? r.expr : '???';
        const bSpan = document.createElement('span'); bSpan.className = 'badge'; bSpan.textContent = found ? 'OK' : 'LOCK';
        row.appendChild(eSpan); row.appendChild(bSpan);
        card.appendChild(row);
      });
      grid.appendChild(card);
    });
  }

  function renderStageModal() {
    const list = document.getElementById('stage-list');
    list.replaceChildren();
    ISLANDS.forEach((isl) => {
      const isCur = isl.id === state.curIslandId;
      const card = document.createElement('div');
      card.className = 'stage-card' + (isCur ? ' active' : '') + (!isl.unlocked ? ' locked' : '');
      const info = document.createElement('div');
      info.className = 'stage-info';
      const h3 = document.createElement('h3');
      h3.textContent = `${isl.badge} · ${isl.name} [${isl.tierTag}] (×${isl.mult})`;
      const p = document.createElement('p');
      p.textContent = isl.desc;
      info.appendChild(h3); info.appendChild(p);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stage-btn';
      btn.textContent = isl.mastered ? 'Mastered' : isCur ? 'Active' : isl.unlocked ? 'Open' : 'Build Bridge';
      btn.disabled = true;
      card.appendChild(info); card.appendChild(btn);
      list.appendChild(card);
    });
  }

  /* =========================================================================
     UI LISTENERS & INPUT
     ========================================================================= */
  const modalBackdrop = document.getElementById('modal-backdrop');
  const stageBackdrop = document.getElementById('stage-backdrop');
  document.getElementById('btn-log').addEventListener('click', () => { ensureAudio(); renderLogicModal(); modalBackdrop.classList.add('open'); });
  document.getElementById('btn-close-modal').addEventListener('click', () => modalBackdrop.classList.remove('open'));
  modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) modalBackdrop.classList.remove('open'); });

  document.getElementById('btn-stages').addEventListener('click', () => { ensureAudio(); renderStageModal(); stageBackdrop.classList.add('open'); });
  document.getElementById('btn-close-stages').addEventListener('click', () => stageBackdrop.classList.remove('open'));
  stageBackdrop.addEventListener('click', (e) => { if (e.target === stageBackdrop) stageBackdrop.classList.remove('open'); });

  document.getElementById('btn-eject-mech').addEventListener('click', () => { ensureAudio(); ejectActiveVehicle(); });
  const btnVehAct = document.getElementById('btn-vehicle-action');
  if (btnVehAct) btnVehAct.addEventListener('click', () => { ensureAudio(); triggerYardVehicleAction(); });

  const btnMute = document.getElementById('btn-mute');
  btnMute.addEventListener('click', () => {
    muted = !muted;
    btnMute.textContent = muted ? 'SFX OFF' : 'SFX';
    btnMute.classList.toggle('muted-off', muted);
    if (!muted) ensureAudio();
  });
  function resetCurrentLevel() {
    const curId = state.curIslandId;
    const isl = ISLANDS[curId];
    if (!isl) return;
    const ok = window.confirm(
      `Reset progress on LVL ${curId + 1} (${isl.name})?\n\nThis resets this level's contracts and clears loose/jammed bits while keeping your money, machines, and other levels.`
    );
    if (!ok) return;

    // Reset contracts & mastery on current level only
    isl.contractIdx = 0;
    isl.contractProg = 0;
    isl.mastered = false;

    // Clear player's carried stack
    while (player.stack.length) {
      const it = player.stack.pop();
      if (it && it.mesh) scene.remove(it.mesh);
    }

    // Clear spawner trays on current level
    spawners.forEach((sp) => {
      if (sp.islandId !== curId) return;
      while (sp.items.length) {
        const it = sp.items.pop();
        if (it && it.mesh) scene.remove(it.mesh);
      }
      sp.timer = 0;
    });

    // Clear machine queues/slots/trays/malfunctions on current level & guarantee meshes visible
    machines.forEach((m) => {
      if (m.islandId !== curId) return;
      if (m.unlocked && m.model && m.model.group) {
        m.model.group.visible = true;
        m.model.popTime = 1;
        m.model.group.scale.setScalar(1);
      }
      while (m.outItems.length) {
        const it = m.outItems.pop();
        if (it && it.mesh) scene.remove(it.mesh);
      }
      m.inQueue.length = 0;
      m.slotA = null;
      m.slotB = null;
      if (Array.isArray(m.simdLanes)) m.simdLanes.fill(null);
      m.procTimer = 0;
      m.clogTimer = 0;
      if (m.labelA) m.labelA.sNode.textContent = 'Empty';
      if (m.labelB) m.labelB.sNode.textContent = 'Empty';
      if (m.malfunction && typeof setMachineMalfunction === 'function') {
        setMachineMalfunction(m, false);
      }
    });

    // Clear bots' carried stacks on current level
    bots.forEach((b) => {
      if (b.islandId !== curId) return;
      while (b.stack.length) {
        const it = b.stack.pop();
        if (it && it.mesh) scene.remove(it.mesh);
      }
    });

    player.pos.set(isl.cx, isl.y || 0, isl.cz + 3);
    player.char.root.position.copy(player.pos);
    refreshDockLabels();
    updateHUD();
    updateGoal();
    saveGameStateBPN1();
    spawnFloatText(new THREE.Vector3(isl.cx, (isl.y || 0) + 2.6, isl.cz + 2), `LVL ${curId + 1} PROGRESS RESET!`, '#38bdf8');
  }

  function wipeAllSaveData() {
    const ok = window.confirm(
      'WIPE ALL SAVE DATA?\n\nThis permanently deletes ALL money, piggy bank, equipment, levels, codex history, and sorting yard layout, and restarts from LVL 1.'
    );
    if (!ok) return;
    skipSaveOnUnload = true;
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k === BPN1_STORAGE_KEY || k === YARD_MAP_STORAGE_KEY ||
            k.startsWith('bit_factory_') || k.startsWith('bpn1_') ||
            k.startsWith('bf_')) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch (_) {}
    window.location.reload();
  }

  document.getElementById('btn-reset').addEventListener('click', resetCurrentLevel);
  const btnWipeSave = document.getElementById('btn-wipe-save');
  if (btnWipeSave) btnWipeSave.addEventListener('click', wipeAllSaveData);

  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    ensureAudio();
    if (e.code === 'KeyE' && typeof wh !== 'undefined' && wh && wh.forklift && wh.forklift.piloted) { ejectWarehouseForklift(); return; }
    if (e.code === 'KeyE' && (mech.piloted || titan.piloted || stacker.piloted || (reclaim.loader && reclaim.loader.piloted) || (reclaim.dozer && reclaim.dozer.piloted))) ejectActiveVehicle();
    if (e.code === 'Space' && !buildMode.active && typeof wh !== 'undefined' && wh && wh.forklift && wh.forklift.piloted) {
      e.preventDefault();
      triggerWarehouseAction();
      return;
    }
    if (e.code === 'Space' && !buildMode.active && ((reclaim.loader && reclaim.loader.piloted) || (reclaim.dozer && reclaim.dozer.piloted))) {
      e.preventDefault();
      triggerYardVehicleAction();
    }
    if (e.code === 'KeyV' && buildMode.active && btnInspectTool) btnInspectTool.click();
    if (e.code === 'KeyR' && buildMode.active && btnRotateTool) btnRotateTool.click();
    if (e.code === 'KeyF' && buildMode.active) {
      const pairs = { tdivert: 'tdivert_r', tdivert_r: 'tdivert', corner: 'corner_r', corner_r: 'corner', bridge_l: 'bridge_r', bridge_r: 'bridge_l' };
      const inspK = buildMode.inspectedCell ? gridKey(buildMode.inspectedCell.col, buildMode.inspectedCell.row) : '';
      const inspTile = buildMode.inspectedCell ? ((buildMode.inspectedCell.layer === 'upper' ? reclaim.upperTiles.get(inspK) : reclaim.gridTiles.get(inspK)) || reclaim.upperTiles.get(inspK) || reclaim.gridTiles.get(inspK)) : null;
      if (inspTile && pairs[inspTile.type]) {
        inspTile.type = pairs[inspTile.type];
        scene.remove(inspTile.group);
        const newG = buildTileGeometryGroup(inspTile.type, false, true);
        newG.position.copy(inspTile.pos);
        newG.rotation.y = DIRS[inspTile.dir].rotY;
        scene.add(newG);
        inspTile.group = newG;
        if (inspTile.label) t_lbl(inspTile);
        sfxMuxClick();
        renderInspector();
      } else if (pairs[buildMode.tool]) {
        buildMode.tool = pairs[buildMode.tool];
        sfxMuxClick();
        renderBuilderUI();
        updateBuildGhost();
      }
    }
    if (e.code === 'Escape' && buildMode.active) setBuildMode(false);
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  const joyBase = document.getElementById('joy-base');
  const joyKnob = document.getElementById('joy-knob');
  const joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, maxR: 42 };

  canvas.addEventListener('contextmenu', (e) => {
    if (buildMode.active) e.preventDefault();
  });
  canvas.addEventListener('wheel', (e) => {
    if (!buildMode.active) return;
    e.preventDefault();
    const delta = Math.sign(e.deltaY) * 0.22;
    buildMode.zoom = Math.max(0.95, Math.min(4.6, buildMode.zoom + delta));
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#hud-chrome, .modal-overlay, #build-hud')) return;
    ensureAudio();
    if (buildMode.active) {
      buildMode.touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // Middle mouse, Shift+Left drag, or 2-finger touch -> pan / pinch-zoom camera!
      if (e.button === 1 || (e.button === 0 && e.shiftKey) || buildMode.touchPts.size >= 2) {
        e.preventDefault();
        buildMode.panning = true;
        buildMode.dragging = false;
        buildMode.panLastX = e.clientX;
        buildMode.panLastY = e.clientY;
        if (buildMode.touchPts.size === 2) {
          const pts = Array.from(buildMode.touchPts.values());
          buildMode.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          buildMode.panLastX = (pts[0].x + pts[1].x) * 0.5;
          buildMode.panLastY = (pts[0].y + pts[1].y) * 0.5;
        }
        return;
      }
      const cell = raycastYardCell(e.clientX, e.clientY);
      buildMode.hoverCell = cell;
      buildMode.dragging = true;
      buildMode.dragButton = e.button;
      buildMode.lastPaintKey = '';
      buildMode.spinCell = null;
      if (cell) applyBuildActionAt(cell.col, cell.row, e.button, false);
      updateBuildGhost();
      return;
    }
    joy.active = true; joy.id = e.pointerId;
    joy.ox = e.clientX; joy.oy = e.clientY;
    joy.dx = 0; joy.dy = 0;
    joyBase.style.left = `${joy.ox}px`;
    joyBase.style.top = `${joy.oy}px`;
    joyBase.style.display = 'block';
    joyKnob.style.transform = 'translate(-50%, -50%)';
  });
  window.addEventListener('pointermove', (e) => {
    if (buildMode.active) {
      if (buildMode.touchPts.has(e.pointerId)) {
        buildMode.touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (buildMode.panning) {
        let cx = e.clientX, cy = e.clientY;
        if (buildMode.touchPts.size === 2) {
          const pts = Array.from(buildMode.touchPts.values());
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (buildMode.pinchDist > 10 && d > 10) {
            buildMode.zoom = Math.max(0.95, Math.min(4.6, buildMode.zoom * (buildMode.pinchDist / d)));
          }
          buildMode.pinchDist = d;
          cx = (pts[0].x + pts[1].x) * 0.5;
          cy = (pts[0].y + pts[1].y) * 0.5;
        }
        const dx = cx - buildMode.panLastX;
        const dy = cy - buildMode.panLastY;
        buildMode.panLastX = cx;
        buildMode.panLastY = cy;
        const panScale = 0.042 * buildMode.zoom;
        const wx = -(dx + dy) * panScale;
        const wz = -(dy - dx) * panScale;
        buildMode.camTarget.x = Math.max(bonusIsland.cx - 42, Math.min(bonusIsland.cx + 40, buildMode.camTarget.x + wx));
        buildMode.camTarget.z = Math.max(bonusIsland.cz - 38, Math.min(bonusIsland.cz + 38, buildMode.camTarget.z + wz));
        return;
      }
      const hitPt = raycastYardWorldPt(e.clientX, e.clientY);
      const cell = hitPt
        ? (() => {
            const c = Math.round((hitPt.x - GRID_X0) / GRID_CELL);
            const r = Math.round((hitPt.z - GRID_Z0) / GRID_CELL);
            return (c >= 0 && c < GRID_COLS && r >= 0 && r < GRID_ROWS) ? { col: c, row: r } : null;
          })()
        : null;

      // Hold & Drag on a placed piece -> spin its orientation live in the drag direction!
      if (buildMode.dragging && buildMode.dragButton === 0 && buildMode.spinCell && hitPt) {
        const sc = buildMode.spinCell;
        const wp = cellWorldPos(sc.col, sc.row);
        const dx = hitPt.x - wp.x;
        const dz = hitPt.z - wp.z;
        const dist = Math.hypot(dx, dz);
        if (dist >= 0.72) {
          const newDir = Math.abs(dx) >= Math.abs(dz) ? (dx < 0 ? 0 : 2) : (dz > 0 ? 1 : 3);
          const map = sc.layer === 'upper' ? reclaim.upperTiles : reclaim.gridTiles;
          const tile = map.get(gridKey(sc.col, sc.row));
          if (tile && tile.dir !== newDir) {
            tile.dir = newDir;
            tile.group.rotation.y = DIRS[newDir].rotY;
            if (tile.label) t_lbl(tile);
            buildMode.dir = newDir;
            buildMode.manualDir = true;
            sc.spun = true;
            updateRotateBtn();
            renderInspector();
            sfxMuxClick(tile.pos);
            saveSortingYardMap();
            coopSend({ kind: 'tile_update', col: tile.col, row: tile.row, layer: sc.layer, type: tile.type, dir: tile.dir, rule: tile.rule ? { op: tile.rule.op, param: tile.rule.param } : null });
          }
        }
        buildMode.hoverCell = cell;
        updateBuildGhost();
        return;
      }

      const prevHover = buildMode.hoverCell;
      const movedCell = (!prevHover && cell) || (prevHover && cell && (prevHover.col !== cell.col || prevHover.row !== cell.row));
      buildMode.hoverCell = cell;
      if (movedCell && cell && !buildMode.dragging) {
        buildMode.manualDir = false;
        const detected = autoDetectTileDir(cell.col, cell.row, buildMode.tool);
        if (detected !== null && detected !== buildMode.dir) {
          buildMode.dir = detected;
          updateRotateBtn();
        }
      }
      updateBuildGhost();
      if (buildMode.dragging && cell && (buildMode.dragButton === 2 || buildMode.tool === 'demolish')) {
        applyBuildActionAt(cell.col, cell.row, buildMode.dragButton, true);
      }
      return;
    }
    if (!joy.active || e.pointerId !== joy.id) return;
    const vx = e.clientX - joy.ox, vy = e.clientY - joy.oy;
    const dist = Math.hypot(vx, vy);
    const clamped = Math.min(dist, joy.maxR);
    const ang = Math.atan2(vy, vx);
    const kx = Math.cos(ang) * clamped, ky = Math.sin(ang) * clamped;
    joy.dx = dist > 5 ? kx / joy.maxR : 0;
    joy.dy = dist > 5 ? ky / joy.maxR : 0;
    joyKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
  });
  function stopJoy(e) {
    if (e && buildMode.touchPts) buildMode.touchPts.delete(e.pointerId);
    if (buildMode.dragging) { buildMode.dragging = false; buildMode.lastPaintKey = ''; buildMode.spinCell = null; }
    if (!buildMode.touchPts || buildMode.touchPts.size === 0) {
      buildMode.panning = false;
      buildMode.pinchDist = 0;
    }
    if (!joy.active || e.pointerId !== joy.id) return;
    joy.active = false; joy.dx = 0; joy.dy = 0;
    joyBase.style.display = 'none';
  }
  window.addEventListener('pointerup', stopJoy);
  window.addEventListener('pointercancel', stopJoy);

  /* =========================================================================
     STACK, TRAY & INTERACTIONS
     ========================================================================= */
  function isTitanLifter(actor) {
    return actor === player && (titan.piloted || stacker.piloted);
  }
  function isHeavyLifter(actor) {
    return (actor === player && (mech.piloted || titan.piloted || stacker.piloted)) || actor.vehicle === 'forklift' || actor.vehicle === 'drone';
  }
  function stackWeight(actor) {
    if (actor === player && stacker.piloted) return actor.stack.length;
    if (isHeavyLifter(actor)) return actor.stack.length;
    let w = 0;
    for (const it of actor.stack) w += (BIT_DEF[it.kind].weight || 1);
    return w;
  }
  function canCarryKind(actor, kind, cap) {
    const def = BIT_DEF[kind];
    // Hyster 32 Sea Container Forklift: ONLY lifts 40ft rectangular sea containers, 1 at a time!
    if (actor === player && stacker.piloted) {
      if (!def.isContainer) return 'stackerContainerOnly';
      return actor.stack.length < 1 ? 'ok' : 'full';
    }
    // Giant 40ft sea containers can ONLY be lifted by the Hyster 32 Sea Container Forklift!
    if (def.isContainer) return 'stackerOnly';
    if (def.mechOnly && !isHeavyLifter(actor)) return 'mechOnly';
    const w = isHeavyLifter(actor) ? 1 : (def.weight || 1);
    if (stackWeight(actor) + w <= cap) return 'ok';
    if (actor.stack.length === 0) return 'ok';
    return 'full';
  }
  function footCarrySpeedMult() {
    if (stacker.piloted) return 1.38;
    if (titan.piloted) return 1.05;
    if (mech.piloted) return 1.12;
    if (reclaim.dozer && reclaim.dozer.piloted) return Math.max(0.36, 0.94 - (reclaim.dozer.loadResist || 0) * 0.58);
    if (reclaim.loader && reclaim.loader.piloted) return Math.max(0.74, 1.14 - reclaim.loader.carry.length * 0.024);
    let heavy = 0;
    for (const it of player.stack) {
      const w = BIT_DEF[it.kind].weight || 1;
      if (w >= 2) heavy += (w - 1);
    }
    return Math.max(0.52, 1.0 - heavy * 0.085);
  }

  function getStackSlotWorld(actor, idx) {
    if (actor === player && titan.piloted) {
      const sinY = Math.sin(actor.rotY), cosY = Math.cos(actor.rotY);
      const layer = Math.floor(idx / 4);
      const col = (idx % 2) - 0.5;
      const row = Math.floor((idx % 4) / 2);
      const backDist = 3.9 + row * 1.5;
      return new THREE.Vector3(
        actor.pos.x - sinY * backDist + cosY * (col * 1.9),
        5.4 + layer * 1.08,
        actor.pos.z - cosY * backDist - sinY * (col * 1.9)
      );
    }
    if (actor === player && stacker.piloted) {
      // Hyster 32 top-lift spreader holds 1x 40ft container suspended cleanly under its 4 twist-locks!
      const sinY = Math.sin(actor.rotY), cosY = Math.cos(actor.rotY);
      const fwdDist = 4.13;
      const liftY = stacker.char && stacker.char.liftY !== undefined ? stacker.char.liftY : 2.1;
      return new THREE.Vector3(actor.pos.x + sinY * fwdDist, liftY - 0.35, actor.pos.z + cosY * fwdDist);
    }
    const isMechMode = actor === player && mech.piloted;
    if (isMechMode) {
      const layer = Math.floor(idx / 4);
      const col = (idx % 2) - 0.5;
      const row = Math.floor((idx % 4) / 2);
      const backDist = 1.45 + row * 0.92;
      const sinY = Math.sin(actor.rotY), cosY = Math.cos(actor.rotY);
      const bx = actor.pos.x - sinY * backDist + cosY * (col * 0.96);
      const bz = actor.pos.z - cosY * backDist - sinY * (col * 0.96);
      return new THREE.Vector3(bx, 1.92 + layer * 0.72, bz);
    }
    let yAcc = 0;
    for (let k = 0; k < idx && k < actor.stack.length; k++) {
      yAcc += 0.48 * (BIT_DEF[actor.stack[k].kind].scale || 1.0);
    }
    if (actor.vehicle === 'forklift') {
      const fwdX = actor.pos.x + Math.sin(actor.rotY) * 1.25;
      const fwdZ = actor.pos.z + Math.cos(actor.rotY) * 1.25;
      return new THREE.Vector3(fwdX, (actor.pos.y || 0) + 0.5 + yAcc, fwdZ);
    }
    if (actor.vehicle === 'drone') {
      return new THREE.Vector3(actor.pos.x, (actor.pos.y || 0) + 1.35 + (idx % 2) * 0.52, actor.pos.z);
    }
    const backX = actor.pos.x - Math.sin(actor.rotY) * 0.74;
    const backZ = actor.pos.z - Math.cos(actor.rotY) * 0.74;
    return new THREE.Vector3(backX, (actor.pos.y || 0) + 1.08 + yAcc, backZ);
  }

  function addToStack(actor, kind, fromWorldPos) {
    const mesh = createBitMesh(kind);
    const item = { kind, mesh, x: actor.pos.x, z: actor.pos.z };
    const idx = actor.stack.length;
    actor.stack.push(item);
    const dest = getStackSlotWorld(actor, idx);
    mesh.visible = false;
    const flyMesh = createBitMesh(kind);
    launchFlyItem(flyMesh, fromWorldPos, dest, 0.2, 1.45, () => {
      scene.remove(flyMesh);
      mesh.visible = true;
      scene.add(mesh);
    });
    if (actor === player) { sfxPickup(actor.stack.length); updateHUD(); }
  }

  function popFromStack(actor, predicate) {
    for (let i = actor.stack.length - 1; i >= 0; i--) {
      if (!predicate || predicate(actor.stack[i])) {
        const [removed] = actor.stack.splice(i, 1);
        scene.remove(removed.mesh);
        if (actor === player) updateHUD();
        return removed;
      }
    }
    return null;
  }

  function updateWobbleStack(actor, dt) {
    const isMechMode = actor === player && (mech.piloted || titan.piloted || stacker.piloted);
    if (isMechMode || actor.vehicle === 'forklift' || actor.vehicle === 'drone') {
      for (let i = 0; i < actor.stack.length; i++) {
        const it = actor.stack[i];
        const target = getStackSlotWorld(actor, i);
        const alpha = 1 - Math.exp(-18 * dt);
        it.x += (target.x - it.x) * alpha;
        it.z += (target.z - it.z) * alpha;
        it.mesh.position.set(it.x, target.y, it.z);
        it.mesh.rotation.y = actor.rotY;
      }
      return;
    }
    const baseBackX = actor.pos.x - Math.sin(actor.rotY) * 0.68;
    const baseBackZ = actor.pos.z - Math.cos(actor.rotY) * 0.68;
    let prevX = baseBackX, prevZ = baseBackZ;
    let yAcc = (actor.pos.y || 0) + 1.08;
    const n = actor.stack.length;
    for (let i = 0; i < n; i++) {
      const it = actor.stack[i];
      const sc = BIT_DEF[it.kind].scale || 1.0;
      // Progressive inertia lag: higher blocks curve more noticeably on turns and spring back cleanly on stop!
      const followRate = Math.max(5.2, 23 - i * 1.15);
      const alpha = 1 - Math.exp(-followRate * dt);
      it.x += (prevX - it.x) * alpha;
      it.z += (prevZ - it.z) * alpha;
      const dx = prevX - it.x;
      const dz = prevZ - it.z;
      it.mesh.position.set(it.x, yAcc, it.z);
      yAcc += 0.48 * sc;
      it.mesh.rotation.y = actor.rotY;
      it.mesh.rotation.z = Math.max(-0.55, Math.min(0.55, dx * -0.78));
      it.mesh.rotation.x = Math.max(-0.55, Math.min(0.55, dz * 0.78));
      prevX = it.x; prevZ = it.z;
    }
  }

  function pushOutputTray(arr, kind, originPos, trayPos, arcH = 1.65) {
    const mesh = createBitMesh(kind);
    const idx = arr.length;
    const layer = Math.floor(idx / 4);
    const r = Math.min(0.72, 0.18 + (idx % 4) * 0.17 + Math.random() * 0.18);
    const ang = idx * 2.39996 + (Math.random() - 0.5) * 0.45;
    const baseY = Math.max(0, (trayPos.y || 0) - 0.35);
    const target = new THREE.Vector3(trayPos.x + Math.cos(ang) * r, baseY + 0.32 + layer * 0.46 + (Math.random() - 0.5) * 0.06, trayPos.z + Math.sin(ang) * r);
    const rx = (Math.random() - 0.5) * 0.22;
    const ry = Math.random() * Math.PI * 2;
    const rz = (Math.random() - 0.5) * 0.22;
    const entry = { kind, mesh, ready: false };
    arr.push(entry);
    launchFlyItem(mesh, originPos, target, 0.28, arcH, () => {
      mesh.position.copy(target);
      mesh.rotation.set(rx, ry, rz);
      entry.ready = true;
    });
  }

  function takeOutputTray(arr, actor, maxCount = 1, filterFn = null) {
    const cap = actor === player ? activeCapacity() : actor.capacity;
    let taken = 0;
    let blockedMechOnly = false;
    let blockedStackerOnly = false;
    let blockedStackerContainerOnly = false;
    for (let i = arr.length - 1; i >= 0 && taken < maxCount; i--) {
      if (arr[i].ready && (!filterFn || filterFn(arr[i]))) {
        const check = canCarryKind(actor, arr[i].kind, cap);
        if (check === 'stackerOnly') { blockedStackerOnly = true; continue; }
        if (check === 'stackerContainerOnly') { blockedStackerContainerOnly = true; continue; }
        if (check === 'mechOnly') { blockedMechOnly = true; continue; }
        if (check !== 'ok') continue;
        const entry = arr.splice(i, 1)[0];
        const from = entry.mesh.position.clone();
        scene.remove(entry.mesh);
        addToStack(actor, entry.kind, from);
        taken += 1;
      }
    }
    if (taken === 0 && blockedStackerOnly && actor === player && actor.warnCooldown <= 0) {
      actor.warnCooldown = 1.6;
      sfxGateZero();
      spawnFloatText(new THREE.Vector3(actor.pos.x, 3.4, actor.pos.z), '40FT CONTAINER! USE HYSTER 32 FORKLIFT!', '#f87171');
    } else if (taken === 0 && blockedStackerContainerOnly && actor === player && actor.warnCooldown <= 0) {
      actor.warnCooldown = 1.6;
      sfxGateZero();
      spawnFloatText(new THREE.Vector3(actor.pos.x, 3.4, actor.pos.z), 'HYSTER 32 LIFTS 40FT CONTAINERS ONLY! USE TITAN!', '#fbbf24');
    } else if (taken === 0 && blockedMechOnly && actor === player && actor.warnCooldown <= 0) {
      actor.warnCooldown = 1.6;
      sfxGateZero();
      spawnFloatText(new THREE.Vector3(actor.pos.x, 2.4, actor.pos.z), 'TOO HEAVY! CLIMB INTO MK-IV EXO-SUIT!', '#f87171');
    }
    return taken > 0;
  }

  function dist2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  function machineInputFilter(type, m = null) {
    if (type === 'not') return (it) => it.kind === '0' || it.kind === '1';
    if (type === 'and' || type === 'xor' || type === 'adder') return (it) => BIT_DEF[it.kind].num <= 1;
    if (type === 'shift' || type === 'catapult' || type === 'loop') return (it) => isShiftable(it.kind);
    if (type === 'mux') {
      if (m && m.outKind === 'byte') return (it) => BIT_DEF[it.kind].num >= 64;
      return (it) => isMuxInput(it.kind);
    }
    if (type === 'kb') {
      if (m && m.inAKind === 'byte') return (it) => it.kind === 'byte';
      if (m && m.inAKind === 'num32' && m.inBKind === 'num64') return (it) => it.kind === 'num32' || it.kind === 'num64';
      return (it) => it.kind === 'num32' || it.kind === 'num64' || it.kind === 'byte';
    }
    if (type === 'simd') return (it) => isSimdInput(it.kind);
    return () => true;
  }

  function handleInteractions(actor, isPlayer, dt) {
    const cap = isPlayer ? activeCapacity() : actor.capacity;
    const isMech = isPlayer && (mech.piloted || titan.piloted || stacker.piloted);
    const grabBatch = (isPlayer && titan.piloted) ? 4 : (isPlayer && stacker.piloted) ? 1 : isMech ? 4 : actor.vehicle === 'forklift' ? 2 : 1;
    const pMag = (isPlayer && personalBank && personalBank.robot) ? (personalBank.robot.magnet * 0.35) : 0;
    const reachBonus = ((isPlayer && (titan.piloted || stacker.piloted)) ? 2.1 : isMech ? 0.65 : 0) + pMag;

    if (isPlayer) {
      actor.pickupCooldown = Math.max(0, actor.pickupCooldown - dt);
      actor.dropCooldown = Math.max(0, actor.dropCooldown - dt);
      actor.drainCooldown = Math.max(0, actor.drainCooldown - dt);
      actor.warnCooldown = Math.max(0, actor.warnCooldown - dt);
      mech.reboardCooldown = Math.max(0, mech.reboardCooldown - dt);
    } else {
      actor.cooldown = Math.max(0, actor.cooldown - dt);
    }
    const canPick = isPlayer ? actor.pickupCooldown <= 0 : actor.cooldown <= 0;
    const canDrop = isPlayer ? actor.dropCooldown <= 0 : actor.cooldown <= 0;

    // 0. Climb into MK-IV Mech Suit, Super Mega Titan Robot, or Giant Container Reach-Stacker
    if (isPlayer) {
      titan.reboardCooldown = Math.max(0, titan.reboardCooldown - dt);
      stacker.reboardCooldown = Math.max(0, stacker.reboardCooldown - dt);
    }
    if (isPlayer && !mech.piloted && !titan.piloted && !stacker.piloted && !mech.boarding && !titan.boarding) {
      if (mech.unlocked && mech.reboardCooldown <= 0 && dist2D(actor.pos, mech.pos) < 2.05) {
        boardMech();
        return;
      }
      if (titan.unlocked && titan.reboardCooldown <= 0 && dist2D(actor.pos, titan.pos) < 3.8) {
        boardTitan();
        return;
      }
      if (stacker.unlocked && stacker.reboardCooldown <= 0 && dist2D(actor.pos, stacker.pos) < 3.0) {
        boardStacker();
        return;
      }
    }

    // 0b. LVL 9 Mega Container Press & Fixed STS Sea-Container Crane interactions (Player)
    if (isPlayer && ISLANDS[8].unlocked) {
      if (megaPress && megaPress.unlocked) {
        // Feed EXACTLY 1x 1024 + 1x 4096 into Mega Container Press
        if (canDrop && actor.stack.length > 0 && (!megaPress.has1024 || !megaPress.has4096) && dist2D(actor.pos, megaPress.inPos) < 2.8 + reachBonus) {
          const need1024 = !megaPress.has1024;
          const need4096 = !megaPress.has4096;
          const popped = popFromStack(actor, (it) => (need1024 && it.kind === 'kb') || (need4096 && it.kind === 'vec4'));
          if (popped) {
            if (popped.kind === 'kb') megaPress.has1024 = true;
            if (popped.kind === 'vec4') megaPress.has4096 = true;
            megaPress.inLbl.sNode.textContent = `1024 ${megaPress.has1024 ? '✓' : '✗'} · 4096 ${megaPress.has4096 ? '✓' : '✗'}`;
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(megaPress.pos.x, 2.2, megaPress.pos.z), 0.24, 2.2, () => {
              scene.remove(fly);
            });
            sfxDrop();
            actor.dropCooldown = 0.22;
          } else if (actor.warnCooldown <= 0 && actor.stack.some((it) => it.kind === 'kb' || it.kind === 'vec4')) {
            actor.warnCooldown = 1.5;
            sfxGateZero();
            spawnFloatText(new THREE.Vector3(megaPress.inPos.x, 2.8, megaPress.inPos.z), need1024 ? 'NEED 1024 BLOCK NEXT!' : 'NEED 4096 BLOCK NEXT!', '#fbbf24');
          }
        }
        // Pick up Giant 40FT Container blocks from press output (Hyster 32 only, 1 at a time!)
        if (canPick && megaPress.outItems.length > 0 && dist2D(actor.pos, megaPress.outPos) < 3.4 + reachBonus) {
          if (takeOutputTray(megaPress.outItems, actor, 1)) {
            actor.pickupCooldown = 0.32;
          }
        }
      }
      // Drop Giant 40FT Container into the STS Quay Crane apron transfer lane (aligned parallel to ship hull!)
      if (stsCrane && canDrop && actor.stack.length > 0 && dist2D(actor.pos, stsCrane.dropPos) < 4.6 + reachBonus) {
        const popped = popFromStack(actor, (it) => it.kind === 'container');
        if (popped) {
          const cm = createBitMesh('container');
          const dest = new THREE.Vector3(stsCrane.dropPos.x, 0.82, stsCrane.dropPos.z);
          launchFlyItem(cm, getStackSlotWorld(actor, actor.stack.length), dest, 0.28, 1.4, () => {
            cm.position.copy(dest);
            cm.rotation.set(0, 0, 0);
            stsCrane.queue.push(cm);
          });
          sfxDrop();
          actor.dropCooldown = 0.4;
        }
      }
    }

    const botIsl = !isPlayer ? ISLANDS[actor.islandId] : null;
    const botActiveC = !isPlayer ? getActiveContract(actor.islandId) : null;
    const botWantList = !isPlayer ? (botActiveC ? botActiveC.accept : botIsl.postAccept) : null;
    const botMachines = !isPlayer ? machines.filter((m) => m.islandId === actor.islandId && m.unlocked && m.type !== 'catapult' && m.type !== 'loop' && m.type !== 'simd') : null;

    // 0c. BITWISE SORTING YARD: BUILDER PAD, TRAY/CLOG PICKUP & RING DROPOFF
    if (isPlayer && ISLANDS[9].unlocked && !stacker.piloted) {
      reclaim.shopCooldown = Math.max(0, reclaim.shopCooldown - dt);

      // Open Build Mode once when stepping onto the Builder Pad (never auto-closes or re-triggers until you step off!)
      const onShopPad = dist2D(actor.pos, reclaim.shopPadPos) < 2.1;
      if (onShopPad && !reclaim.wasOnShopPad && !buildMode.active) {
        openYardShop();
      }
      reclaim.wasOnShopPad = onShopPad;

      // Player on foot picks up blocks diverted onto any Bitwise Gate side pickup tray!
      if (canPick && stackWeight(actor) < cap) {
        for (const tile of reclaim.gridTiles.values()) {
          if (!isDiverterType(tile.type) || !tile.divertItems || tile.divertItems.length === 0) continue;
          const bDir = DIRS[divertBranchDir(tile)];
          const trayPos = { x: tile.pos.x + bDir.dx * 3.1, z: tile.pos.z + bDir.dz * 3.1 };
          if (dist2D(actor.pos, trayPos) < 2.6 + reachBonus) {
            if (takeOutputTray(tile.divertItems, actor, Math.min(grabBatch, cap - actor.stack.length))) {
              actor.pickupCooldown = 0.14;
              break;
            }
          }
        }
      }

      // Player on foot can also clear spilled blocks from any physical Clog Pile!
      if (canPick && stackWeight(actor) < cap && reclaim.clogPiles.size > 0) {
        for (const pile of reclaim.clogPiles.values()) {
          if (pile.items.length === 0 || dist2D(actor.pos, pile.pos) > 2.8 + reachBonus) continue;
          const popped = popFromClogPile(pile);
          if (popped) {
            const m = createBitMesh(popped.kind);
            const slotIdx = actor.stack.length;
            actor.stack.push({ kind: popped.kind, mesh: m, ready: true });
            const slotPos = getStackSlotWorld(actor, slotIdx);
            m.position.copy(slotPos);
            scene.add(m);
            actor.pickupCooldown = 0.14;
            sfxPickup(actor.stack.length, actor.pos);
            updateHUD();
            break;
          }
        }
      }

      // Manual drop onto ROM Sort Pad when carrying blocks on foot
      if (canDrop && actor.stack.length > 0 && dist2D(actor.pos, reclaim.romPos) < 3.4) {
        const popped = popFromStack(actor, () => true);
        if (popped) {
          pushToRomPad(popped.kind, getStackSlotWorld(actor, actor.stack.length));
          actor.dropCooldown = 0.12;
          sfxDrop(reclaim.romPos);
        }
      }

      // Driveable Wheel Loader & Bulldozer boarding (walk up to cab!)
      const ld = reclaim.loader;
      const dz = reclaim.dozer;
      const inAnyVeh = mech.piloted || titan.piloted || stacker.piloted || (ld && ld.piloted) || (dz && dz.piloted);
      if (ld) {
        ld.ejectCooldown = Math.max(0, ld.ejectCooldown - dt);
        if (!inAnyVeh && !ld.remotePilotId && !buildMode.active && ld.ejectCooldown <= 0 && dist2D(actor.pos, ld.pos) < 2.6) {
          ld.piloted = true;
          player.char.root.visible = false;
          const eb = document.getElementById('btn-eject-mech');
          if (eb) { eb.textContent = 'EJECT LOADER [E]'; eb.classList.add('active'); }
          const ab = document.getElementById('btn-vehicle-action');
          if (ab) { ab.textContent = `🚜 SCOOP BUCKET (${ld.carry.length}/${ld.cap}) [SPACE]`; ab.classList.add('active'); }
          sfxUnlock();
          spawnFloatText(new THREE.Vector3(ld.pos.x, 3.6, ld.pos.z), '🚜 WHEEL LOADER BOARDED! [SPACE] SCOOP · [E] EXIT', '#facc15');
          updateHUD();
        }
      }
      if (dz) {
        dz.ejectCooldown = Math.max(0, dz.ejectCooldown - dt);
        const stillFree = !(ld && ld.piloted) && !inAnyVeh;
        if (stillFree && !dz.remotePilotId && !buildMode.active && dz.ejectCooldown <= 0 && dist2D(actor.pos, dz.pos) < 2.6) {
          dz.piloted = true;
          player.char.root.visible = false;
          const eb = document.getElementById('btn-eject-mech');
          if (eb) { eb.textContent = 'EJECT DOZER [E]'; eb.classList.add('active'); }
          const ab = document.getElementById('btn-vehicle-action');
          if (ab) { ab.textContent = '🚧 BLADE SHOVE [SPACE]'; ab.classList.add('active'); }
          sfxUnlock();
          spawnFloatText(new THREE.Vector3(dz.pos.x, 3.6, dz.pos.z), '🚧 BULLDOZER BOARDED! [SPACE] SHOVE · [E] EXIT', '#facc15');
          updateHUD();
        }
      }

      // Manual ring drop if player carries blocks on foot
      if (canDrop && actor.stack.length > 0) {
        for (const bay of reclaimBays) {
          if (dist2D(actor.pos, bay.pos) < 2.4 + reachBonus) {
            const popped = popFromStack(actor, (it) => BIT_DEF[it.kind].num === bay.num && it.kind !== 'and0' && it.kind !== 'xor0');
            if (popped) {
              depositIntoReclaimBay(bay, popped.kind, getStackSlotWorld(actor, actor.stack.length));
              actor.dropCooldown = 0.14;
              break;
            }
          }
        }
      }
    }

    // 1. Spawners (Hyster 32 NEVER picks up regular blocks!)
    if (canPick && stackWeight(actor) < cap && !(isPlayer && stacker.piloted)) {
      for (const sp of spawners) {
        if (!ISLANDS[sp.islandId].unlocked) continue;
        if (!isPlayer) {
          if (sp.islandId !== actor.islandId) continue;
          const dockWants = botWantList.includes(sp.kind);
          const machineNeeds = botMachines.some((m) => machineInputFilter(m.type, m)({ kind: sp.kind }) && (m.inPos ? m.inQueue.length < 16 : (m.slotA === null || m.slotB === null)));
          if (!dockWants && !machineNeeds) continue;
        }
        if (dist2D(actor.pos, { x: sp.pos.x + 1.15, z: sp.pos.z }) < 1.7 + reachBonus && sp.items.length > 0) {
          const room = cap - actor.stack.length;
          if (takeOutputTray(sp.items, actor, Math.min(grabBatch, room))) {
            if (isPlayer) actor.pickupCooldown = isMech ? 0.22 : 0.11; else actor.cooldown = 0.18;
            break;
          }
        }
      }
    }

    // 2. Contract Ship Docks (Hyster 32 skips regular docks — it only feeds the STS Quay Crane!)
    if (canDrop && actor.stack.length > 0 && !(isPlayer && stacker.piloted)) {
      for (const dock of shipDocks) {
        if (!ISLANDS[dock.islandId].unlocked) continue;
        if (!isPlayer && dock.islandId !== actor.islandId) continue;
        if (dist2D(actor.pos, dock.dropPos) < 2.25 + reachBonus) {
          const veh = dock.model && dock.model.vehicle;
          if (veh && veh.state !== 'docked') {
            if (isPlayer && actor.warnCooldown <= 0) {
              actor.warnCooldown = 1.4;
              sfxGateZero();
              spawnFloatText(new THREE.Vector3(dock.pos.x, 2.8, dock.pos.z), `WAIT FOR ${VEHICLE_LABELS[dock.vehicleType] || 'TRANSPORT'}!`, '#fbbf24');
            }
            continue;
          }
          const dockIsl = ISLANDS[dock.islandId];
          const dockC = getActiveContract(dock.islandId);
          dock.inFlight = dock.inFlight || 0;
          const remSlots = dockC ? Math.max(0, dockC.qty - dockIsl.contractProg - dock.inFlight) : grabBatch;
          if (dockC && remSlots <= 0) continue;
          const dumpCount = Math.min(grabBatch, actor.stack.length, dockC ? remSlots : grabBatch);
          let dumpedAny = false;
          for (let k = 0; k < dumpCount; k++) {
            const popped = isPlayer
              ? popFromStack(actor)
              : popFromStack(actor, (it) => botWantList.includes(it.kind));
            if (popped) {
              dumpedAny = true;
              const isContractMatch = dockC && dockC.accept.includes(popped.kind);
              if (isContractMatch) dock.inFlight += 1;
              const fly = createBitMesh(popped.kind);
              const kindCopy = popped.kind;
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(dock.pos.x, (dock.pos.y || 0) + 0.75, dock.pos.z), 0.22, 1.85, () => {
                scene.remove(fly);
                if (isContractMatch) dock.inFlight = Math.max(0, (dock.inFlight || 1) - 1);
                deliverToDock(dock, kindCopy);
              });
            }
          }
          if (dumpedAny) {
            if (isPlayer) actor.dropCooldown = isMech ? 0.2 : 0.12; else actor.cooldown = 0.16;
            break;
          }
        }
      }
    }

    // 2b. LVL 8 Laydown Yard Bays (0 -> 1024)
    if (isPlayer && canDrop && actor.stack.length > 0 && ISLANDS[7].unlocked) {
      for (const bay of laydownBays) {
        if (bay.items.length >= bay.qty) continue;
        if (dist2D(actor.pos, bay.pos) < 2.0 + reachBonus) {
          const popped = popFromStack(actor, (it) => BIT_DEF[it.kind].num === bay.num);
          if (popped) {
            const idx = bay.items.length;
            const slotMesh = createBitMesh(popped.kind);
            const sc = BIT_DEF[popped.kind].scale || 1.0;
            const targetPos = new THREE.Vector3(
              bay.pos.x + (idx === 0 ? -0.45 : 0.45),
              0.24 * sc + 0.12,
              bay.pos.z
            );
            bay.items.push({ kind: popped.kind, mesh: slotMesh });
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), targetPos, 0.22, 1.75, () => {
              scene.remove(fly);
              slotMesh.position.copy(targetPos);
              scene.add(slotMesh);
            });
            sfxGateOk();
            if (bay.items.length >= bay.qty) {
              bay.lbl.tNode.textContent = `BAY ${bay.labelText} ✓`;
              bay.lbl.sNode.textContent = `FULL (${bay.qty}/${bay.qty})`;
              bay.pad.ringMat.color.setHex(0x34d399);
              bay.lbl.el.style.borderColor = '#34d399';
              bay.lbl.sNode.style.color = '#6ee7b7';
              spawnFloatText(new THREE.Vector3(bay.pos.x, 2.5, bay.pos.z), `BAY ${bay.labelText} COMPLETE!`, '#34d399');
            } else {
              bay.lbl.sNode.textContent = `${bay.items.length} / ${bay.qty}`;
              spawnFloatText(new THREE.Vector3(bay.pos.x, 2.2, bay.pos.z), `LOADED BAY ${bay.labelText}!`, bay.hex);
            }
            const filledCount = laydownBays.filter((b) => b.items.length >= b.qty).length;
            if (laydownHeaderLabel) {
              laydownHeaderLabel.sNode.textContent = `${filledCount} / ${laydownBays.length} BAYS FILLED`;
            }
            if (!state.laydownComplete && filledCount >= laydownBays.length) {
              state.laydownComplete = true;
              sfxSimdBlast();
              setTimeout(() => sfxBridgeOpen(), 260);
              if (laydownHeaderLabel) {
                laydownHeaderLabel.tNode.textContent = 'LAYDOWN YARD COMPLETE! ★';
                laydownHeaderLabel.sNode.textContent = 'ALL ROWS 0 → 1024 FILLED!';
              }
              spawnFloatText(new THREE.Vector3(mechIsland.cx, 4.5, mechIsland.cz - 15.2), 'ALL LAYDOWN BAYS 0 → 1024 COMPLETE!', '#fde047');
            }
            actor.dropCooldown = isMech ? 0.16 : 0.12;
            updateGoal();
            updateHUD();
            break;
          }
        }
      }
    }

    // 3. Machines
    for (const m of machines) {
      if (!m.unlocked) continue;
      const filterFn = machineInputFilter(m.type, m);

      if (isPlayer && m.selPos) {
        m.selCooldown = Math.max(0, m.selCooldown - dt);
        if (m.selCooldown <= 0 && dist2D(actor.pos, m.selPos) < 1.15 + reachBonus) {
          m.muxSel = m.muxSel === 0 ? 1 : 0;
          m.selCooldown = 0.85;
          m.labelSel.tNode.textContent = `SEL = ${m.muxSel}`;
          m.labelSel.sNode.textContent = m.muxSel === 0 ? 'Routing D0 → M0' : 'Routing D1 → M1';
          sfxMuxClick();
          spawnFloatText(new THREE.Vector3(m.pos.x, 2.8, m.pos.z), `MUX SEL → D${m.muxSel}`, '#67e8f9');
        }
      }

      if (m.type === 'simd') {
        if (isPlayer && dist2D(actor.pos, m.simdFeedPos) < 2.35 + reachBonus) {
          if (m.malfunction) {
            if (actor.warnCooldown <= 0) {
              actor.warnCooldown = 1.6;
              sfxGateZero();
              spawnFloatText(new THREE.Vector3(m.pos.x, 3.2, m.pos.z), 'SIMD JAMMED! Press [R] to clear or grab output!', '#f87171');
            }
          } else if (!mech.piloted) {
            if (actor.warnCooldown <= 0) {
              actor.warnCooldown = 1.6;
              sfxGateZero();
              spawnFloatText(new THREE.Vector3(m.pos.x, 3.2, m.pos.z), 'CLIMB INTO MK-IV MECH SUIT!', '#f87171');
            }
          } else if (canDrop && actor.stack.length > 0) {
            let loadedAny = false;
            for (let lane = 0; lane < 4; lane++) {
              if (m.simdLanes[lane] !== null) continue;
              const popped = popFromStack(actor, filterFn);
              if (!popped) break;
              m.simdLanes[lane] = popped.kind;
              loadedAny = true;
              const fly = createBitMesh(popped.kind);
              const lx = m.pos.x - 2.25 + lane * 1.5;
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(lx, 1.5, m.pos.z + 0.5), 0.24, 2.2, () => scene.remove(fly));
            }
            if (loadedAny) {
              sfxDrop();
              const count = m.simdLanes.filter((x) => x !== null).length;
              m.labelSimdFeed.sNode.textContent = `Loaded ${count}/4 Lanes`;
              actor.dropCooldown = 0.26;
            }
          }
        }
        if (canPick && !(isPlayer && stacker.piloted) && stackWeight(actor) < cap && m.outItems.length > 0 && dist2D(actor.pos, m.outPos) < 2.35 + reachBonus) {
          if (isPlayer && coop.room && coop.connected && m.outItems.length > 0) {
            const topItem = m.outItems[m.outItems.length - 1];
            coopSend({ kind: 'machine_take', id: m.id, itemKind: topItem.kind, reqId: String(Date.now()) });
            actor.pickupCooldown = 0.18;
          } else if (takeOutputTray(m.outItems, actor, Math.min(grabBatch, cap - actor.stack.length))) {
            if (isPlayer) {
              actor.pickupCooldown = 0.16;
              const effMax = (typeof getMachineMaxOut === 'function') ? getMachineMaxOut(m) : m.maxOut;
              if (m.malfunction && m.malfunctionReason === 'clog' && m.outItems.length <= Math.max(0, effMax - 4)) {
                setMachineMalfunction(m, false);
                sfxGateOk(m.pos);
                spawnFloatText(new THREE.Vector3(m.pos.x, 3.0, m.pos.z), '✓ SIMD CLOG CLEARED!', '#34d399');
                if (dronePenalty && dronePenalty.active && typeof releaseDronePenalty === 'function') releaseDronePenalty('Cleared a factory jam!');
              }
            } else actor.cooldown = 0.18;
          }
        }
        continue;
      }

      if (!m.unlocked || (m.group && !m.group.visible)) continue;
      if (m.inPos) {
        if (canDrop && actor.stack.length > 0 && m.inQueue.length < 24 && dist2D(actor.pos, m.inPos) < 1.45 + reachBonus) {
          const popped = popFromStack(actor, filterFn);
          if (popped) {
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.pos.x, (m.pos.y || 0) + 1.2, m.pos.z), 0.2, 1.4, () => { scene.remove(fly); if (coop.room && coop.connected) { coopSend({ kind: 'machine_load', id: m.id, mtype: m.type, slot: 'q', itemKind: popped.kind }); } else { m.inQueue.push(popped.kind); } });
            if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.14; } else actor.cooldown = 0.2;
          }
        }
      } else {
        if (canDrop && actor.stack.length > 0) {
          if (m.slotA === null && dist2D(actor.pos, m.inAPos) < 1.35 + reachBonus) {
            const popped = popFromStack(actor, filterFn);
            if (popped) {
              m.slotA = popped.kind; m.labelA.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`; if (coop.room && coop.connected) coopSend({ kind: 'machine_load', id: m.id, mtype: m.type, slot: 'a', itemKind: popped.kind });
              const fly = createBitMesh(popped.kind);
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.inAPos.x, (m.inAPos.y || 0) + 0.85, m.inAPos.z), 0.19, 1.25, () => scene.remove(fly));
              if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.18; } else actor.cooldown = 0.22;
            }
          } else if (m.slotB === null && dist2D(actor.pos, m.inBPos) < 1.35 + reachBonus) {
            const popped = popFromStack(actor, filterFn);
            if (popped) {
              m.slotB = popped.kind; m.labelB.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`; if (coop.room && coop.connected) coopSend({ kind: 'machine_load', id: m.id, mtype: m.type, slot: 'b', itemKind: popped.kind });
              const fly = createBitMesh(popped.kind);
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.inBPos.x, (m.inBPos.y || 0) + 0.85, m.inBPos.z), 0.19, 1.25, () => scene.remove(fly));
              if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.18; } else actor.cooldown = 0.22;
            }
          }
        }
      }

      if (m.type !== 'catapult' && m.type !== 'loop') {
        if (!isPlayer && m.malfunction) continue;
        if (canPick && stackWeight(actor) < cap && m.outItems.length > 0 && dist2D(actor.pos, m.outPos) < 1.6 + reachBonus) {
          const outFilter = isPlayer
            ? null
            : (o) => botWantList.includes(o.kind) || botMachines.some((dm) => dm.id !== m.id && machineInputFilter(dm.type, dm)(o) && (dm.inPos ? dm.inQueue.length < 4 : (dm.slotA === null || dm.slotB === null)));
          if (isPlayer && coop.room && coop.connected && m.outItems.length > 0) {
            const topItem = m.outItems[m.outItems.length - 1];
            coopSend({ kind: 'machine_take', id: m.id, itemKind: topItem.kind, reqId: String(Date.now()) });
            actor.pickupCooldown = 0.18;
          } else if (takeOutputTray(m.outItems, actor, Math.min(grabBatch, cap - actor.stack.length), outFilter)) {
            if (isPlayer) {
              actor.pickupCooldown = 0.12;
              if (m.malfunction && m.malfunctionReason === 'clog' && m.outItems.length <= Math.max(0, m.maxOut - 4)) {
                setMachineMalfunction(m, false);
                sfxGateOk(m.pos);
                spawnFloatText(new THREE.Vector3(m.pos.x, 2.8, m.pos.z), '✓ CLOG CLEARED!', '#34d399');
                if (dronePenalty && dronePenalty.active && typeof releaseDronePenalty === 'function') releaseDronePenalty('Cleared a factory jam!');
              }
            } else actor.cooldown = 0.18;
          }
        }
      }
    }

    // 4. Unlock & Mastery-Gated Bridge Pads (Player only)
    if (isPlayer && actor.drainCooldown <= 0) {
      for (const pad of unlockPads) {
        if (!pad.visible || pad.done || !ISLANDS[pad.islandId].unlocked) continue;
        if (dist2D(actor.pos, pad.pos) < pad.radius + 0.45 + reachBonus) {
          if (pad.reqShip && shippedCount(pad.reqShip.kinds) < pad.reqShip.qty) {
            if (actor.warnCooldown <= 0) {
              actor.warnCooldown = 1.5;
              sfxGateZero();
              const need = pad.reqShip.qty - shippedCount(pad.reqShip.kinds);
              spawnFloatText(new THREE.Vector3(pad.pos.x, 2.2, pad.pos.z), `SHIP ${need} MORE ${pad.reqShip.label} FIRST!`, '#f87171');
            }
            break;
          }
          if (pad.requiresMastery !== null && !ISLANDS[pad.requiresMastery].mastered) {
            if (actor.warnCooldown <= 0) {
              actor.warnCooldown = 1.6;
              sfxGateZero();
              const c = getActiveContract(pad.requiresMastery);
              spawnFloatText(new THREE.Vector3(pad.pos.x, (pad.pos.y || 0) + 2.2, pad.pos.z), `FINISH ORDERS FIRST: ${c ? c.short : ''}`, '#f87171');
            }
            break;
          }
          if (pad.requiresRobotLv && typeof getRobotTotalLevel === 'function' && getRobotTotalLevel() < pad.requiresRobotLv) {
            if (actor.warnCooldown <= 0) {
              actor.warnCooldown = 1.8;
              sfxGateZero();
              spawnFloatText(new THREE.Vector3(pad.pos.x, (pad.pos.y || 0) + 2.2, pad.pos.z), `LEVEL UP ROBOT TO LV.${pad.requiresRobotLv} FIRST! (Use 🐷 Piggy Bank)`, '#facc15');
            }
            break;
          }
          if (state.cash < 1) break;
          const remaining = pad.cost - pad.paid;
          const chunk = Math.min(remaining, Math.max(1, Math.ceil(pad.cost / 18)), Math.floor(state.cash));
          if (chunk > 0) {
            state.cash -= chunk;
            pad.paid += chunk;
            pad.ring.setProgress(pad.paid / pad.cost);
            pad.label.sNode.textContent = `$${Math.max(0, pad.cost - pad.paid).toLocaleString()}`;
            actor.drainCooldown = 0.055;
            sfxCoin(2);
            updateHUD();

            const bill = createCashBundleMesh();
            bill.scale.setScalar(0.85);
            launchFlyItem(bill, new THREE.Vector3(actor.pos.x, (actor.pos.y || 0) + (isMech ? 2.4 : 1.35), actor.pos.z), new THREE.Vector3(pad.pos.x, (pad.pos.y || 0) + 0.22, pad.pos.z), 0.19, 1.75, () => scene.remove(bill));

            const justDone = pad.paid >= pad.cost;
            if (justDone) {
              sfxUnlock();
              if (!pad.repeatable) { pad.done = true; setPadVisibility(pad, false); }
              window._hydratingFactorySnap = true; try { pad.onUnlock(); } finally { window._hydratingFactorySnap = false; }
              spawnBuildBurst(pad.pos);
            }
            if (coop.room) {
              coopSend({ kind: 'pad_fund', padId: pad.id, chunk, paid: pad.paid, done: pad.done, justUnlocked: justDone });
            }
            break;
          }
        }
      }
    }
  }

  /* =========================================================================
     FLEET AI (MINIONS, FORKLIFTS, DRONES), CONVEYORS & GANTRY CRANES
     ========================================================================= */
  function machineHasOpenSlot(m) {
    return m.inPos ? m.inQueue.length < 16 : (m.slotA === null || m.slotB === null);
  }

  function pickBotTarget(b) {
    const dock = shipDocks.find((d) => d.islandId === b.islandId);
    const isl = ISLANDS[b.islandId];
    const activeC = getActiveContract(b.islandId);
    const wantList = activeC ? activeC.accept : isl.postAccept;
    const localMachines = machines.filter((m) => m.islandId === b.islandId && m.unlocked && m.type !== 'catapult' && m.type !== 'loop' && m.type !== 'simd');
    const localSpawners = spawners.filter((s) => s.islandId === b.islandId);
    const veh = dock && dock.model && dock.model.vehicle;
    const dockReady = !veh || veh.state === 'docked';

    // 1. Carrying a contract-wanted block -> ship it (or stage neatly in front of dock if vehicle is returning)
    if (b.stack.some((it) => wantList.includes(it.kind))) {
      return dockReady ? dock.dropPos : new THREE.Vector3(dock.dropPos.x, 0, dock.dropPos.z - 1.35);
    }

    // 2. Carrying an input block for a local machine with an open slot -> feed it immediately!
    for (const m of localMachines) {
      const f = machineInputFilter(m.type, m);
      if (b.stack.some(f)) {
        if (m.inPos && m.inQueue.length < 16) return m.inPos;
        if (!m.inPos && m.slotA === null) return m.inAPos;
        if (!m.inPos && m.slotB === null) return m.inBPos;
      }
    }

    // 3. If stack has room, prioritise picking up ready contract outputs -> downstream inputs -> needed raw spawners
    if (b.stack.length < b.capacity) {
      // 3a. Ready machine output wanted by the active contract
      for (let i = localMachines.length - 1; i >= 0; i--) {
        if (localMachines[i].outItems.some((o) => o.ready && wantList.includes(o.kind))) {
          return localMachines[i].outPos;
        }
      }
      // 3b. Ready machine output needed by another local machine with an open slot
      for (let i = 0; i < localMachines.length; i++) {
        const srcM = localMachines[i];
        const needed = srcM.outItems.some((o) => o.ready && localMachines.some((dm) => dm.id !== srcM.id && machineHasOpenSlot(dm) && machineInputFilter(dm.type, dm)(o)));
        if (needed) return srcM.outPos;
      }
      // 3c. Spawner directly wanted by the dock
      for (const sp of localSpawners) {
        if (wantList.includes(sp.kind) && sp.items.length > 0) {
          return new THREE.Vector3(sp.pos.x + 1.15, 0, sp.pos.z);
        }
      }
      // 3d. Spawner needed by an unlocked machine that has an open slot
      for (const sp of localSpawners) {
        if (sp.items.length > 0 && localMachines.some((m) => machineHasOpenSlot(m) && machineInputFilter(m.type, m)({ kind: sp.kind }))) {
          return new THREE.Vector3(sp.pos.x + 1.15, 0, sp.pos.z);
        }
      }
    }

    // 4. Holding items whose target machine is momentarily full -> wait beside that machine's input pad
    for (const m of localMachines) {
      if (b.stack.some(machineInputFilter(m.type, m))) {
        return m.inPos || m.inAPos;
      }
    }

    // 5. Idle staging: wait near the highest-tier machine output so we scoop finished blocks immediately
    if (localMachines.length > 0) return localMachines[localMachines.length - 1].outPos;
    return localSpawners[0] ? new THREE.Vector3(localSpawners[0].pos.x + 1.15, 0, localSpawners[0].pos.z) : dock.dropPos;
  }

  function computeBotSteering(b, dirX, dirZ, actorRad) {
    let sx = dirX, sz = dirZ;
    // Proactive look-ahead tangential steering around machines & spawners
    for (const m of machines) {
      if (!m.unlocked || m.islandId !== b.islandId) continue;
      const mRad = (m.type === 'simd' ? 1.55 : m.type === 'mux' ? 1.15 : 0.92) + actorRad + 1.1;
      const ox = m.pos.x - b.pos.x, oz = m.pos.z - b.pos.z;
      const d = Math.hypot(ox, oz);
      if (d > 0.01 && d < mRad) {
        const ahead = (ox * dirX + oz * dirZ) / d;
        if (ahead > 0.1) {
          const strength = ((mRad - d) / mRad) * 2.1;
          // Tangential steer using consistent avoidSide so bot curves cleanly around the obstacle
          sx += (-oz / d) * b.avoidSide * strength - (ox / d) * strength * 0.5;
          sz += ( ox / d) * b.avoidSide * strength - (oz / d) * strength * 0.5;
        }
      }
    }
    for (const sp of spawners) {
      if (sp.islandId !== b.islandId) continue;
      const sRad = 0.65 + actorRad + 0.75;
      const ox = sp.pos.x - b.pos.x, oz = sp.pos.z - b.pos.z;
      const d = Math.hypot(ox, oz);
      if (d > 0.01 && d < sRad) {
        const ahead = (ox * dirX + oz * dirZ) / d;
        if (ahead > 0.15) {
          const strength = ((sRad - d) / sRad) * 1.6;
          sx += (-oz / d) * b.avoidSide * strength;
          sz += ( ox / d) * b.avoidSide * strength;
        }
      }
    }
    // Gentle bot-to-bot separation so minions & forklifts don't clump or block each other
    for (const other of bots) {
      if (other === b || !other.active || other.islandId !== b.islandId || other.char.kind === 'drone') continue;
      const ox = b.pos.x - other.pos.x, oz = b.pos.z - other.pos.z;
      const d = Math.hypot(ox, oz);
      if (d > 0.01 && d < 1.55) {
        const sep = ((1.55 - d) / 1.55) * 1.25;
        sx += (ox / d) * sep;
        sz += (oz / d) * sep;
      }
    }
    if (b.detourTimer > 0) {
      // Active stuck-escape detour: steer firmly perpendicular to target
      sx = -dirZ * b.avoidSide * 0.9 + dirX * 0.35;
      sz =  dirX * b.avoidSide * 0.9 + dirZ * 0.35;
    }
    const len = Math.hypot(sx, sz) || 1;
    return { x: sx / len, z: sz / len };
  }

  function updateBots(dt) {
    bots.forEach((b) => {
      if (!b.active) return;
      if (b.detourTimer > 0) b.detourTimer = Math.max(0, b.detourTimer - dt);
      const target = pickBotTarget(b);
      let moving = false;
      if (target) {
        const dx = target.x - b.pos.x, dz = target.z - b.pos.z, d = Math.hypot(dx, dz);
        if (d > 0.5) {
          moving = true;
          const prevBX = b.pos.x, prevBZ = b.pos.z;
          const isDrone = b.char.kind === 'drone';
          const rad = b.char.kind === 'forklift' ? 0.52 : 0.36;
          const dir = isDrone ? { x: dx / d, z: dz / d } : computeBotSteering(b, dx / d, dz / d, rad);
          const step = Math.min(d, b.speed * dt);
          b.pos.x += dir.x * step;
          b.pos.z += dir.z * step;
          if (!isDrone) {
            resolveObstacles(b.pos, rad, prevBX, prevBZ, dir.x, dir.z);
            // Stuck detector: if ground bot barely moved over 0.45s while trying to move, trigger detour
            b.stuckTimer += dt;
            if (b.stuckTimer >= 0.45) {
              const moved = Math.hypot(b.pos.x - b.lastCheckX, b.pos.z - b.lastCheckZ);
              if (moved < 0.22) {
                b.avoidSide *= -1;
                b.detourTimer = 0.7;
              }
              b.lastCheckX = b.pos.x;
              b.lastCheckZ = b.pos.z;
              b.stuckTimer = 0;
            }
          }
          const mx = b.pos.x - prevBX, mz = b.pos.z - prevBZ;
          if (Math.hypot(mx, mz) > 0.005) b.rotY = Math.atan2(mx, mz);
          b.walkCycle += dt * 12;
        } else {
          b.stuckTimer = 0;
          b.lastCheckX = b.pos.x;
          b.lastCheckZ = b.pos.z;
        }
      }
      b.char.root.position.copy(b.pos);
      b.char.root.rotation.y = b.rotY;

      if (b.char.kind === 'forklift') {
        if (moving) b.char.wheels.forEach((w) => { w.rotation.x += dt * 10; });
        const targetLift = b.stack.length > 0 ? 0.48 : 0.26;
        b.char.forkGroup.position.y += (targetLift - b.char.forkGroup.position.y) * Math.min(1, dt * 8);
        b.char.beacon.material.emissiveIntensity = 0.7 + Math.sin(performance.now() * 0.015) * 0.5;
      } else if (b.char.kind === 'drone') {
        b.char.rotors.forEach((r) => { r.rotation.y += dt * 28; });
        b.char.bodyGroup.position.y = 2.65 + Math.sin(performance.now() * 0.006 + b.pos.x) * 0.16;
        b.char.beam.visible = b.stack.length > 0;
      } else {
        animateRobot(b.char, moving, b.walkCycle, dt);
      }

      handleInteractions(b, false, dt);
      updateWobbleStack(b, dt);
    });
  }

  function updateConveyors(dt) {
    conveyors.forEach((c) => {
      if (!c.active) return;
      c.beltTex.offset.y -= dt * 1.4;
      c.timer += dt;

      if (c.timer >= c.interval && c.items.length < 4) {
        const srcM = machines.find((m) => m.id === c.srcId && m.unlocked);
        const dstM = machines.find((m) => m.id === c.dstId && m.unlocked);
        if (srcM && dstM && srcM.outItems.length > 0) {
          const idx = srcM.outItems.findIndex((o) => o.ready && (!c.filterKinds || c.filterKinds.includes(o.kind)));
          if (idx >= 0) {
            const entry = srcM.outItems.splice(idx, 1)[0];
            c.timer = 0;
            entry.mesh.position.copy(c.start);
            entry.mesh.position.y = 0.48;
            c.items.push({ kind: entry.kind, mesh: entry.mesh, p: 0 });
          }
        }
      }

      for (let i = c.items.length - 1; i >= 0; i--) {
        const it = c.items[i];
        it.p += (c.speed * dt) / Math.max(1, c.len);
        if (it.p >= 1) {
          const dstM = machines.find((m) => m.id === c.dstId && m.unlocked);
          scene.remove(it.mesh);
          c.items.splice(i, 1);
          if (dstM) {
            if (dstM.inPos && dstM.inQueue.length < 24) {
              dstM.inQueue.push(it.kind);
            } else if (!dstM.inPos) {
              if (dstM.slotA === null) {
                dstM.slotA = it.kind; dstM.labelA.sNode.textContent = `Loaded: ${BIT_DEF[it.kind].label}`;
                if (coop.room && coop.connected && coop.isHost) coopSend({ kind: 'machine_load', id: dstM.id, mtype: dstM.type, slot: 'a', itemKind: it.kind });
              } else if (dstM.slotB === null) {
                dstM.slotB = it.kind; dstM.labelB.sNode.textContent = `Loaded: ${BIT_DEF[it.kind].label}`;
                if (coop.room && coop.connected && coop.isHost) coopSend({ kind: 'machine_load', id: dstM.id, mtype: dstM.type, slot: 'b', itemKind: it.kind });
              }
            }
          }
        } else {
          it.mesh.position.lerpVectors(c.start, c.end, it.p);
          it.mesh.position.y = 0.48;
        }
      }
    });
  }

  function updateGantryCranes(dt) {
    gantryCranes.forEach((cr) => {
      if (!cr.active) return;
      const srcM = machines.find((m) => m.id === cr.srcMachineId && m.unlocked);
      const dstM = machines.find((m) => m.id === cr.dstMachineId && m.unlocked);
      if (!srcM || !dstM) return;

      let targetX = cr.midX;
      if (!cr.carrying) {
        targetX = srcM.outPos.x;
        const dx = targetX - cr.curX;
        if (Math.abs(dx) > 0.25) {
          cr.curX += Math.sign(dx) * Math.min(Math.abs(dx), 8.5 * dt);
        } else if (srcM.outItems.length > 0) {
          const idx = srcM.outItems.findIndex((o) => o.ready);
          if (idx >= 0) {
            const entry = srcM.outItems.splice(idx, 1)[0];
            cr.carrying = entry.kind;
            cr.carryMesh = entry.mesh;
          }
        }
      } else {
        targetX = dstM.pos.x;
        const dx = targetX - cr.curX;
        if (Math.abs(dx) > 0.25) {
          cr.curX += Math.sign(dx) * Math.min(Math.abs(dx), 8.5 * dt);
        } else if (dstM.slotA === null || dstM.slotB === null) {
          if (dstM.slotA === null) {
            dstM.slotA = cr.carrying; dstM.labelA.sNode.textContent = `Loaded: ${BIT_DEF[cr.carrying].label}`;
            if (coop.room && coop.connected && coop.isHost) coopSend({ kind: 'machine_load', id: dstM.id, mtype: dstM.type, slot: 'a', itemKind: cr.carrying });
          } else {
            dstM.slotB = cr.carrying; dstM.labelB.sNode.textContent = `Loaded: ${BIT_DEF[cr.carrying].label}`;
            if (coop.room && coop.connected && coop.isHost) coopSend({ kind: 'machine_load', id: dstM.id, mtype: dstM.type, slot: 'b', itemKind: cr.carrying });
          }
          scene.remove(cr.carryMesh);
          cr.carrying = null;
          cr.carryMesh = null;
          sfxDrop();
        }
      }

      cr.trolley.position.x = cr.curX;
      if (cr.carryMesh) {
        cr.carryMesh.position.set(cr.curX, 2.0, cr.cz);
      }
    });
  }

  /* =========================================================================
     MACHINES, CATAPULTS, MUX, SIMD & BRIDGES
     ========================================================================= */
  function animatePopIn(modelObj, dt) {
    if (modelObj.popTime > 0 && modelObj.popTime < 1) {
      modelObj.popTime = Math.max(0.001, Math.min(1, modelObj.popTime + Math.max(0, dt) * 3.0));
      const t = modelObj.popTime;
      const s = t < 0.7 ? (t / 0.7) * 1.16 : 1.16 - ((t - 0.7) / 0.3) * 0.16;
      modelObj.group.scale.setScalar(s);
    }
  }

  function updateBridges(dt) {
    bridges.forEach((br) => {
      if (!br.opening) return;
      br.elapsed += dt;
      let allDone = true;
      br.planks.forEach((pl) => {
        if (br.elapsed < pl.delay) { allDone = false; return; }
        pl.group.visible = true;
        if (pl.t < 1) {
          allDone = false;
          pl.t = Math.min(1, pl.t + dt * 4.5);
          const s = pl.t < 0.7 ? (pl.t / 0.7) * 1.14 : 1.14 - ((pl.t - 0.7) / 0.3) * 0.14;
          pl.group.scale.setScalar(s);
        }
      });
      if (allDone) br.opening = false;
    });
  }

  function updateMachines(dt) {
    spawners.forEach((sp) => {
      if (!ISLANDS[sp.islandId].unlocked) return;
      if (sp.items.length < sp.maxItems) {
        sp.timer += dt;
        if (sp.timer >= sp.baseInterval) {
          sp.timer = 0;
          pushOutputTray(sp.items, sp.kind, new THREE.Vector3(sp.pos.x - 0.5, (sp.pos.y || 0) + 1.3, sp.pos.z - 0.5), sp.trayPos);
        }
      }
    });

    if (typeof updateSectorHealthAndWidgets === 'function') updateSectorHealthAndWidgets(dt);
    machines.forEach((m) => {
      if (!m.unlocked) return;
      animatePopIn(m.model, dt);
      // Sector-Wide Cascade Failure: if ANY machine in this 8-part sector failed, the WHOLE sector goes down!
      if (typeof isSectorDownForIsland === 'function' && isSectorDownForIsland(m.islandId)) {
        if (m.malfunction && m.malfunctionRing) {
          const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.011);
          m.malfunctionRing.material.opacity = pulse;
        }
        return;
      }

      // Equipment Upgrade Tree, Overclocking, Thermal Wear & Intuitive Malfunctions
      const effMaxOut = (typeof getMachineMaxOut === 'function') ? getMachineMaxOut(m) : m.maxOut;
      const effSpeedMult = (typeof getMachineSpeedMult === 'function') ? getMachineSpeedMult(m) : 1.0;
      const effDt = dt * effSpeedMult;
      if (m.type !== 'catapult' && m.type !== 'loop') {
        const hasWait = m.inPos
          ? (m.inQueue && m.inQueue.length > 0)
          : (m.type === 'simd'
            ? (Array.isArray(m.simdLanes) && m.simdLanes.every((x) => x !== null))
            : (m.type === 'mux' && m.id === 'mux4' ? (m.slotA !== null || m.slotB !== null) : (m.slotA !== null && m.slotB !== null)));
        if (!m.malfunction) {
          // Overclocking thermal wear check while actively running
          const eq = (typeof getMachineEquip === 'function') ? getMachineEquip(m) : null;
          if (eq && eq.ocMode > 0 && hasWait) {
            const heatRate = [0, 0.007, 0.020, 0.050][eq.ocMode] * (eq.mods.cooler ? 0.25 : 1.0);
            if (Math.random() < heatRate * dt) {
              setMachineMalfunction(m, true, 'overheat');
              sfxGateZero(m.pos);
              spawnFloatText(new THREE.Vector3(m.pos.x, (m.pos.y || 0) + 2.9, m.pos.z), '🔥 OVERHEATED! Press [R] for Logic Repair!', '#f97316');
              return;
            }
          }
          if (!(coop.room && coop.connected)) {
            const clogLimit = (typeof getMachineClogTime === 'function') ? getMachineClogTime(m) : 4.0;
            if (m.outItems.length >= effMaxOut && hasWait) {
              m.clogTimer = (m.clogTimer || 0) + dt;
              if (m.clogTimer >= clogLimit) {
                setMachineMalfunction(m, true, 'clog');
                sfxGateZero(m.pos);
                spawnFloatText(new THREE.Vector3(m.pos.x, 2.9, m.pos.z), '⚠ OUTPUT FULL! Pick up 4 blocks to unclog!', '#ef4444');
              }
            } else {
              m.clogTimer = 0;
            }
          }
        } else {
          if (m.malfunctionRing) {
            const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.009);
            m.malfunctionRing.material.opacity = 0.35 + pulse * 0.55;
            const sc = 1.0 + pulse * 0.14;
            m.malfunctionRing.scale.set(sc, sc, 1);
          }
          // Auto-clear genuine output clog once conveyors/bots/player drain output pad
          if (m.malfunctionReason === 'clog' && !(coop.room && coop.connected) && m.outItems.length <= Math.max(0, effMaxOut - 4)) {
            setMachineMalfunction(m, false);
            sfxGateOk(m.pos);
            spawnFloatText(new THREE.Vector3(m.pos.x, (m.pos.y || 0) + 2.8, m.pos.z), '✓ CLOG CLEARED!', '#34d399');
            return;
          }
          // Basic Gate Logic Repair required for Overheat, Logic Drift, Mole Sabotage, or empty-pad Co-Op faults
          m.clogWarnT = (m.clogWarnT || 0) + dt;
          if (m.clogWarnT >= 4.2) {
            m.clogWarnT = 0;
            const warnTxt = m.malfunctionReason === 'sabotage'
              ? '🕵️ SABOTAGED — Press [R] for Logic Repair!'
              : m.malfunctionReason === 'overheat'
                ? '🔥 OVERHEATED — Press [R] for Logic Repair!'
                : m.malfunctionReason === 'drift'
                  ? '⚡ LOGIC DRIFT — Press [R] to recalibrate!'
                  : '⚠ OUTPUT FULL — Pick up 4 blocks to unclog!';
            spawnFloatText(new THREE.Vector3(m.pos.x, (m.pos.y || 0) + 2.8, m.pos.z), warnTxt, m.malfunctionReason === 'drift' ? '#38bdf8' : m.malfunctionReason === 'overheat' ? '#f97316' : '#ef4444');
          }
          return; // Halted until cleared/repaired
        }
      }

      if ((m.type === 'catapult' || m.type === 'loop') && m.model.armPivot) {
        m.model.kick = Math.max(0, m.model.kick - dt * 3.8);
        m.model.armPivot.rotation.x = -0.55 + Math.sin(m.model.kick * Math.PI) * 1.55;
      }

      if (m.type === 'mux') {
        const targetAng = m.muxSel === 0 ? -0.45 : 0.45;
        m.model.selPivot.rotation.y += (targetAng - m.model.selPivot.rotation.y) * Math.min(1, dt * 14);
        m.model.rail0.material.emissiveIntensity = m.muxSel === 0 ? 1.0 : 0.1;
        m.model.rail1.material.emissiveIntensity = m.muxSel === 1 ? 1.0 : 0.1;
        m.model.rail0.material.color.setHex(m.muxSel === 0 ? m.model.inAColor : 0x475569);
        m.model.rail1.material.color.setHex(m.muxSel === 1 ? m.model.inBColor : 0x475569);
      }

      if (m.type === 'not' && m.inQueue.length > 0 && m.outItems.length < effMaxOut) {
        m.procTimer += effDt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 10) * 0.22;
        if (m.procTimer >= 0.45) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          if (coop.room && coop.connected) {
            // Authoritative 20 Hz Go server runner executes machine logic & broadcasts BPN1 binary deltas
            return;
          }
          const b = bitVal(m.inQueue.shift());
          pushOutputTray(m.outItems, b === 0 ? 'not1' : 'not0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          sfxGateOk(m.pos);
          recordRule(b === 0 ? 'NOT_0' : 'NOT_1', new THREE.Vector3(m.pos.x, 2.3, m.pos.z), `NOT ${b} → ${b ? 0 : 1}`, '#34d399');
        }
      } else if (m.type === 'and' && m.slotA !== null && m.slotB !== null && m.outItems.length < effMaxOut) {
        m.procTimer += effDt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          if (coop.room && coop.connected) {
            // Authoritative 20 Hz Go server runner executes machine logic & broadcasts BPN1 binary deltas
            return;
          }
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const res = a & b;
          pushOutputTray(m.outItems, res ? 'and1' : 'and0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (res) sfxGateOk(m.pos); else sfxGateZero(m.pos);
          const rk = `AND_${a}${b}`;
          const msg = res ? '1 & 1 = 1! (BOTH 1)' : `${a} & ${b} = 0 (NEED TWO 1s!)`;
          if (LOGIC_RULES.some((r) => r.id === rk)) recordRule(rk, new THREE.Vector3(m.pos.x, 2.4, m.pos.z), msg, res ? '#fde047' : '#f87171');
          else spawnFloatText(new THREE.Vector3(m.pos.x, 2.4, m.pos.z), msg, '#f87171');
        }
      } else if (m.type === 'xor' && m.slotA !== null && m.slotB !== null && m.outItems.length < effMaxOut) {
        m.procTimer += effDt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          if (coop.room && coop.connected) {
            // Authoritative 20 Hz Go server runner executes machine logic & broadcasts BPN1 binary deltas
            return;
          }
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const res = a ^ b;
          pushOutputTray(m.outItems, res ? 'xor1' : 'xor0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (res) sfxGateOk(m.pos); else sfxGateZero(m.pos);
          const msg = res ? `${a} ^ ${b} = 1! (DIFFERENT!)` : `${a} ^ ${b} = 0 (SAME = 0!)`;
          recordRule(a !== b ? 'XOR_01' : 'XOR_11', new THREE.Vector3(m.pos.x, 2.4, m.pos.z), msg, res ? '#e9d5ff' : '#f87171');
        }
      } else if (m.type === 'adder' && m.slotA !== null && m.slotB !== null && m.outItems.length < effMaxOut) {
        m.procTimer += effDt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          if (coop.room && coop.connected) {
            // Authoritative 20 Hz Go server runner executes machine logic & broadcasts BPN1 binary deltas
            return;
          }
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const sum = a + b;
          pushOutputTray(m.outItems, sum === 2 ? 'num2' : sum === 1 ? '1' : '0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (sum === 2) { sfxGateOk(m.pos); recordRule('ADD_11', new THREE.Vector3(m.pos.x, 2.5, m.pos.z), '1 + 1 = 2 (10₂)!', '#fb923c'); }
          else { sfxGateZero(m.pos); spawnFloatText(new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} + ${b} = ${sum}`, '#cbd5e1'); }
        }
      } else if (m.type === 'shift') {
        if (m.inQueue.length > 0 && m.outItems.length < effMaxOut) {
          m.procTimer += effDt;
          if (m.model.drum) m.model.drum.rotation.x += dt * 13;
          if (m.procTimer >= 0.48) {
            m.procTimer = 0;
            if (coop.room && coop.connected) return;
            const inp = m.inQueue.shift();
            const map = {
              num2:  { next: 'num4',  rule: 'SHL_2',  txt: '2 << 1 = 4 (100₂)!',   col: '#f472b6' },
              num4:  { next: 'num8',  rule: 'SHL_4',  txt: '4 << 1 = 8 (1000₂)!',  col: '#a78bfa' },
              num8:  { next: 'num16', rule: 'SHL_8',  txt: '8 << 1 = 16 (10000₂)!', col: '#22d3ee' },
              num16: { next: 'num32', rule: 'SHL_16', txt: '16 << 1 = 32 (2⁵)!',   col: '#84cc16' },
              num32: { next: 'num64', rule: null,     txt: '32 << 1 = 64 (2⁶)!',   col: '#f87171' },
            };
            const e = map[inp];
            if (e) {
              pushOutputTray(m.outItems, e.next, new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
              sfxGateOk(m.pos);
              if (e.rule) recordRule(e.rule, new THREE.Vector3(m.pos.x, 2.5, m.pos.z), e.txt, e.col);
              else spawnFloatText(new THREE.Vector3(m.pos.x, 2.5, m.pos.z), e.txt, e.col);
            }
          }
        } else if (m.model.drum) {
          m.model.drum.rotation.x += dt * 0.9;
        }
      } else if (m.type === 'catapult' || m.type === 'loop') {
        m.procTimer += effDt;
        if (m.procTimer >= 0.78) {
          let pkgKind = null;
          const launchFrom = new THREE.Vector3(m.pos.x, 1.9, m.pos.z);
          if (m.inQueue.length > 0) {
            pkgKind = m.inQueue.shift();
          } else if (m.sourceMachineId) {
            const src = machines.find((k) => k.id === m.sourceMachineId && k.unlocked);
            if (src && src.outItems.length > 0) {
              const idx = src.outItems.findIndex((o) => o.ready && (m.type === 'loop' ? isMuxInput(o.kind) : isShiftable(o.kind)));
              if (idx >= 0) {
                const entry = src.outItems.splice(idx, 1)[0];
                scene.remove(entry.mesh);
                pkgKind = entry.kind;
              }
            }
          }
          if (pkgKind) {
            m.procTimer = 0;
            m.model.kick = 1.0;
            sfxLaunch(m.pos);
            const tgt = m.targetMachineId ? machines.find((k) => k.id === m.targetMachineId && k.unlocked) : null;
            const alt = m.altTargetMachineId ? machines.find((k) => k.id === m.altTargetMachineId && k.unlocked) : null;

            if (m.type === 'loop' && BIT_DEF[pkgKind].num >= 64 && alt && (alt.slotA === null || alt.slotB === null)) {
              const useA = alt.muxSel === 0 ? (alt.slotA === null) : (alt.slotB !== null);
              const dest = useA ? alt.inAPos : alt.inBPos;
              const fly = createBitMesh(pkgKind);
              launchFlyItem(fly, launchFrom, new THREE.Vector3(dest.x, 1.0, dest.z), 0.72, 6.2, () => {
                scene.remove(fly);
                if (useA && alt.slotA === null) {
                  alt.slotA = pkgKind; alt.labelA.sNode.textContent = `Loaded: ${BIT_DEF[pkgKind].label}`;
                  if (coop.room && coop.connected && coop.isHost) coopSend({ kind: 'machine_load', id: alt.id, mtype: alt.type, slot: 'a', itemKind: pkgKind });
                } else if (alt.slotB === null) {
                  alt.slotB = pkgKind; alt.labelB.sNode.textContent = `Loaded: ${BIT_DEF[pkgKind].label}`;
                  if (coop.room && coop.connected && coop.isHost) coopSend({ kind: 'machine_load', id: alt.id, mtype: alt.type, slot: 'b', itemKind: pkgKind });
                }
              });
              spawnFloatText(new THREE.Vector3(m.pos.x, 2.7, m.pos.z), `FLUNG ${BIT_DEF[pkgKind].label} → MUX!`, '#fde047');
            } else if (tgt && tgt.inQueue.length < 24) {
              const fly = createBitMesh(pkgKind);
              const isLoop = m.type === 'loop';
              launchFlyItem(fly, launchFrom, new THREE.Vector3(tgt.pos.x, 1.4, tgt.pos.z), isLoop ? 0.8 : 0.65, isLoop ? 6.8 : 5.8, () => {
                scene.remove(fly);
                tgt.inQueue.push(pkgKind);
              }, isLoop ? 2.4 : 0);
              if (isLoop) recordRule('LOOP_SHL', new THREE.Vector3(m.pos.x, 2.7, m.pos.z), `LOOP ARC ${BIT_DEF[pkgKind].label} << 1!`, '#67e8f9');
              else spawnFloatText(new THREE.Vector3(m.pos.x, 2.5, m.pos.z), `ARC LAUNCH ${BIT_DEF[pkgKind].label}!`, '#fde047');
            } else {
              const dock = shipDocks.find((d) => d.islandId === m.islandId);
              const fly = createBitMesh(pkgKind);
              const kCopy = pkgKind;
              launchFlyItem(fly, launchFrom, new THREE.Vector3(dock.pos.x, 1.0, dock.pos.z), 0.65, 5.5, () => {
                scene.remove(fly);
                deliverToDock(dock, kCopy);
              });
            }
          }
        }
      } else if (m.type === 'mux') {
        const isBytePacker = m.outKind === 'byte';
        if (isBytePacker) {
          // Byte Packer MUX (LVL 5-7) requires BOTH High (A) and Low (B) lanes loaded with 64+!
          if (m.slotA !== null && m.slotB !== null && m.outItems.length < effMaxOut) {
            m.procTimer += effDt;
            if (m.procTimer >= 0.54) {
              m.procTimer = 0;
              if (coop.room && coop.connected) return;
              const a = m.slotA, b = m.slotB;
              m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
              if (BIT_DEF[a].num >= 64 && BIT_DEF[b].num >= 64) {
                pushOutputTray(m.outItems, 'byte', new THREE.Vector3(m.pos.x, 1.7, m.pos.z), m.outPos, 2.4);
                sfxUnlock(m.pos);
                recordRule('BYTE_FF', new THREE.Vector3(m.pos.x, 2.9, m.pos.z), '64 + 64 → PACKED 255 BYTE!', '#fde047');
              } else {
                // Misfire: under-shifted input rejected!
                pushOutputTray(m.outItems, BIT_DEF[a].num < 64 ? a : b, new THREE.Vector3(m.pos.x, 1.7, m.pos.z), m.outPos, 2.0);
                sfxGateZero(m.pos);
                spawnFloatText(new THREE.Vector3(m.pos.x, 2.9, m.pos.z), 'MISFIRE! NEED 64 IN BOTH LANES FOR 255!', '#f87171');
              }
            }
          }
        } else {
          // 2:1 Lane-Select MUX (LVL 4): requires 16+ on the SELECTED lane (SEL=0 -> D0, SEL=1 -> D1)!
          const chosen = m.muxSel === 0 ? m.slotA : m.slotB;
          if (chosen !== null && m.outItems.length < effMaxOut) {
            m.procTimer += effDt;
            if (m.procTimer >= 0.54) {
              m.procTimer = 0;
              if (coop.room && coop.connected) return;
              const valNum = BIT_DEF[chosen].num;
              if (m.muxSel === 0) { m.slotA = null; m.labelA.sNode.textContent = 'Empty'; }
              else { m.slotB = null; m.labelB.sNode.textContent = 'Empty'; }
              if (valNum < 16) {
                // Unshifted 8 rejected!
                pushOutputTray(m.outItems, chosen, new THREE.Vector3(m.pos.x, 1.7, m.pos.z), m.outPos, 2.0);
                sfxGateZero(m.pos);
                spawnFloatText(new THREE.Vector3(m.pos.x, 2.9, m.pos.z), 'SHIFT 8 → 16 FIRST BEFORE MUX!', '#f87171');
              } else {
                const outKind = m.muxSel === 0 ? 'mux0' : 'mux1';
                pushOutputTray(m.outItems, outKind, new THREE.Vector3(m.pos.x, 1.7, m.pos.z), m.outPos, 2.4);
                sfxUnlock(m.pos);
                if (m.muxSel === 0) recordRule('MUX_SEL0', new THREE.Vector3(m.pos.x, 2.9, m.pos.z), 'SEL=0 → ROUTED D0 (SKY 128)!', '#38bdf8');
                else recordRule('MUX_SEL1', new THREE.Vector3(m.pos.x, 2.9, m.pos.z), 'SEL=1 → ROUTED D1 (ROSE 128)!', '#f472b6');
              }
            }
          }
        }
      } else if (m.type === 'kb' && m.slotA !== null && m.slotB !== null && m.outItems.length < effMaxOut) {
        m.procTimer += effDt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 8) * 0.3;
        if (m.procTimer >= 0.6) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          if (coop.room && coop.connected) return;
          const a = m.slotA, b = m.slotB;
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const wantsMixed32_64 = m.inAKind === 'num32' && m.inBKind === 'num64';
          const valid = wantsMixed32_64
            ? ((a === 'num32' && b === 'num64') || (a === 'num64' && b === 'num32'))
            : (a === 'byte' && b === 'byte');
          if (valid) {
            pushOutputTray(m.outItems, 'kb', new THREE.Vector3(m.pos.x, 1.5, m.pos.z), m.outPos);
            sfxBridgeOpen(m.pos);
            recordRule('KB_1024', new THREE.Vector3(m.pos.x, 2.7, m.pos.z), '1KB = 1024 (2¹⁰)!', '#22d3ee');
          } else {
            pushOutputTray(m.outItems, a, new THREE.Vector3(m.pos.x, 1.5, m.pos.z), m.outPos);
            sfxGateZero(m.pos);
            spawnFloatText(new THREE.Vector3(m.pos.x, 2.7, m.pos.z), wantsMixed32_64 ? 'WRONG PAIR! NEED 32 + 64!' : 'WRONG PAIR! NEED 255 + 255!', '#f87171');
          }
        }
      } else if (m.type === 'simd') {
        const allLoaded = m.simdLanes.every((x) => x !== null);
        if (allLoaded && m.outItems.length < effMaxOut) {
          m.procTimer += effDt;
          m.model.lanePistons.forEach((p, idx) => {
            p.position.y = 1.95 - Math.sin(m.procTimer * 14 + idx * 0.4) * 0.35;
          });
          if (m.procTimer >= 0.65) {
            m.procTimer = 0;
            m.model.lanePistons.forEach((p) => { p.position.y = 1.95; });
            m.simdLanes = [null, null, null, null];
            m.labelSimdFeed.sNode.textContent = 'Loaded 0/4 Lanes';
            pushOutputTray(m.outItems, 'vec4', new THREE.Vector3(m.pos.x, 2.4, m.pos.z), m.outPos, 3.6);
            sfxSimdBlast(m.pos);
            recordRule('SIMD_4X', new THREE.Vector3(m.pos.x, 3.6, m.pos.z), 'SIMD: 4 LANES IN 1 CYCLE!', '#f43f5e');
          }
        }
      }
    });
  }

  /* =========================================================================
     MAIN GAME LOOP
     ========================================================================= */
  let lastTime = performance.now();
  let animId = null;

  function setMachineMalfunction(m, isFault, reason = 'clog') {
    if (!m) return;
    m.malfunction = !!isFault;
    if (m.malfunction) {
      m.malfunctionReason = reason || 'clog';
      m.repairProg = 0;
      const ringHex = m.malfunctionReason === 'drift' ? 0x38bdf8 : m.malfunctionReason === 'overheat' ? 0xf97316 : m.malfunctionReason === 'sabotage' ? 0xe11d48 : 0xef4444;
      if (!m.malfunctionRing) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(1.35, 1.75, 28),
          new THREE.MeshBasicMaterial({ color: ringHex, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(m.pos.x, (m.pos.y || 0) + 0.08, m.pos.z);
        scene.add(ring);
        m.malfunctionRing = ring;
      } else {
        m.malfunctionRing.material.color.setHex(ringHex);
      }
      m.malfunctionRing.visible = true;
      if (m.label && m.label.sNode) {
        if (m._origSubLabel == null) m._origSubLabel = m.label.sNode.textContent;
        m.label.sNode.textContent = m.malfunctionReason === 'sabotage'
          ? '🕵️ SABOTAGED — Press [R] Logic Repair!'
          : m.malfunctionReason === 'overheat'
            ? '🔥 OVERHEATED — Press [R] Logic Repair!'
            : m.malfunctionReason === 'drift'
              ? '⚡ LOGIC DRIFT — Press [R] to recalibrate!'
              : '⚠ OUTPUT FULL — Pick up 4 blocks to unclog!';
      }
      if (m.label && m.label.el) {
        m.label.el.style.borderColor = m.malfunctionReason === 'drift' ? '#38bdf8' : m.malfunctionReason === 'overheat' ? '#f97316' : '#ef4444';
      }
    } else {
      m.clogTimer = 0;
      m.repairProg = 0;
      m.malfunctionReason = '';
      if (m.malfunctionRing) m.malfunctionRing.visible = false;
      if (m.label && m.label.sNode && m._origSubLabel != null) {
        m.label.sNode.textContent = m._origSubLabel;
      }
      if (m.label && m.label.el) m.label.el.style.borderColor = '';
    }
  }

  // Bottom Factory Mini-Map with pulsing red glow for clogged/malfunctioning machines
  const minimapWrapEl = document.getElementById('factory-minimap-wrap');
  const minimapErrBadge = document.getElementById('minimap-err-badge');
  const minimapCanvas = document.getElementById('factory-minimap');
  const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  let minimapTimer = 0;
  let minimapIslandRects = [];

  if (minimapCanvas) {
    minimapCanvas.addEventListener('click', (ev) => {
      if (dronePenalty && dronePenalty.active) return;
      const rect = minimapCanvas.getBoundingClientRect();
      const sx = (ev.clientX - rect.left) * (minimapCanvas.width / Math.max(1, rect.width));
      const sy = (ev.clientY - rect.top) * (minimapCanvas.height / Math.max(1, rect.height));
      for (const hit of minimapIslandRects) {
        if (sx >= hit.x && sx <= hit.x + hit.w && sy >= hit.y && sy <= hit.y + hit.h) {
          const isl = ISLANDS[hit.id];
          if (isl && isl.unlocked) {
            player.pos.set(isl.cx, isl.y || 0, isl.cz);
            state.curIslandId = isl.id;
            updateHUD();
            updateGoal();
            sfxPickup(2);
          }
          break;
        }
      }
    });
  }

  function renderFactoryMinimap(dt) {
    if (!minimapCtx || !minimapCanvas) return;
    minimapTimer += dt;
    if (minimapTimer < 0.07) return;
    minimapTimer = 0;

    const W = minimapCanvas.width, H = minimapCanvas.height;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const isl of ISLANDS) {
      minX = Math.min(minX, isl.cx - isl.w * 0.5);
      maxX = Math.max(maxX, isl.cx + isl.w * 0.5);
      minZ = Math.min(minZ, isl.cz - isl.d * 0.5);
      maxZ = Math.max(maxZ, isl.cz + isl.d * 0.5);
    }
    const padX = 10, padY = 8;
    const scaleX = (W - padX * 2) / Math.max(1, maxX - minX);
    const scaleY = (H - padY * 2) / Math.max(1, maxZ - minZ);
    const toX = (wx) => padX + (wx - minX) * scaleX;
    const toY = (wz) => padY + (wz - minZ) * scaleY;

    minimapCtx.clearRect(0, 0, W, H);
    const now = performance.now();
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0085);

    const errByIsland = new Map();
    let totalErr = 0;
    for (const m of machines) {
      if (m.unlocked && m.malfunction) {
        totalErr++;
        errByIsland.set(m.islandId, (errByIsland.get(m.islandId) || 0) + 1);
      }
    }
    if (minimapWrapEl) minimapWrapEl.classList.toggle('has-error', totalErr > 0);
    if (minimapErrBadge) {
      minimapErrBadge.hidden = totalErr === 0;
      if (totalErr > 0) minimapErrBadge.textContent = `⚠ ${totalErr} CLOGGED`;
    }

    // Draw bridges
    minimapCtx.fillStyle = 'rgba(100, 116, 139, 0.5)';
    for (const b of bridges) {
      if (!b || !b.open || !b.walkRect) continue;
      const bx = toX(b.walkRect.minX), by = toY(b.walkRect.minZ);
      const bw = Math.max(2, (b.walkRect.maxX - b.walkRect.minX) * scaleX);
      const bh = Math.max(2, (b.walkRect.maxZ - b.walkRect.minZ) * scaleY);
      minimapCtx.fillRect(bx, by, bw, bh);
    }

    // Draw islands
    minimapIslandRects = [];
    for (const isl of ISLANDS) {
      const ix = toX(isl.cx - isl.w * 0.5);
      const iy = toY(isl.cz - isl.d * 0.5);
      const iw = Math.max(10, isl.w * scaleX);
      const ih = Math.max(8, isl.d * scaleY);
      minimapIslandRects.push({ id: isl.id, x: ix, y: iy, w: iw, h: ih });
      const hasErr = (errByIsland.get(isl.id) || 0) > 0;
      minimapCtx.save();
      if (hasErr) {
        minimapCtx.shadowColor = 'rgba(239, 68, 68, 0.95)';
        minimapCtx.shadowBlur = 8 + pulse * 10;
      }
      minimapCtx.fillStyle = !isl.unlocked
        ? 'rgba(30, 41, 59, 0.45)'
        : hasErr
          ? `rgba(127, 29, 29, ${0.55 + pulse * 0.25})`
          : (state.curIslandId === isl.id ? 'rgba(56, 189, 248, 0.28)' : 'rgba(51, 65, 85, 0.78)');
      minimapCtx.strokeStyle = hasErr
        ? '#ef4444'
        : !isl.unlocked
          ? 'rgba(71, 85, 105, 0.4)'
          : (state.curIslandId === isl.id ? '#38bdf8' : 'rgba(148, 163, 184, 0.55)');
      minimapCtx.lineWidth = hasErr ? 1.8 : 1;
      minimapCtx.fillRect(ix, iy, iw, ih);
      minimapCtx.strokeRect(ix, iy, iw, ih);
      minimapCtx.restore();

      minimapCtx.fillStyle = isl.unlocked ? '#e2e8f0' : '#64748b';
      minimapCtx.font = 'bold 8px sans-serif';
      minimapCtx.textAlign = 'center';
      minimapCtx.fillText(isl.id === 9 ? 'Y' : isl.id === 10 ? 'M' : String(isl.id + 1), ix + iw * 0.5, iy + ih * 0.5 + 3);
    }

    // Draw machines (glowing red dots for clogged errors, soft cyan for healthy)
    for (const m of machines) {
      if (!m.unlocked) continue;
      const mx = toX(m.pos.x), my = toY(m.pos.z);
      if (m.malfunction) {
        minimapCtx.save();
        minimapCtx.shadowColor = '#ef4444';
        minimapCtx.shadowBlur = 10 + pulse * 10;
        minimapCtx.fillStyle = `rgba(239, 68, 68, ${0.32 + pulse * 0.35})`;
        minimapCtx.beginPath();
        minimapCtx.arc(mx, my, 4.5 + pulse * 3.0, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.fillStyle = '#ff4444';
        minimapCtx.beginPath();
        minimapCtx.arc(mx, my, 2.8, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.restore();
      } else {
        minimapCtx.fillStyle = '#2dd4bf';
        minimapCtx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      }
    }

    // Draw Co-Op teammates
    for (const p of coop.peers.values()) {
      minimapCtx.fillStyle = '#f43f5e';
      minimapCtx.beginPath();
      minimapCtx.arc(toX(p.pos.x), toY(p.pos.z), 2.8, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Draw local player
    minimapCtx.save();
    minimapCtx.shadowColor = '#fde047';
    minimapCtx.shadowBlur = 6;
    minimapCtx.fillStyle = '#fde047';
    minimapCtx.beginPath();
    minimapCtx.arc(toX(player.pos.x), toY(player.pos.z), 3.3, 0, Math.PI * 2);
    minimapCtx.fill();
    if (typeof drawMinimapSectors === 'function') {
      drawMinimapSectors(minimapCtx, minX, maxX, minZ, maxZ, W, H);
    }
    minimapCtx.restore();
  }

  function tick(now) {
    animId = requestAnimationFrame(tick);
    const dt = Math.max(0.001, Math.min(0.05, (now - lastTime) / 1000));
    lastTime = now;

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) { state.comboCount = 0; updateHUD(); }
    }

    const targetZoom = buildMode.active ? buildMode.zoom : (titan.piloted ? 2.2 : stacker.piloted ? 1.85 : mech.piloted ? 1.32 : 1.0);
    if (Math.abs(currentZoom - targetZoom) > 0.002) {
      currentZoom += (targetZoom - currentZoom) * Math.min(1, dt * 4.5);
      applyCameraFrustum();
    }

    if (mech.unlocked) {
      const targetHatch = mech.piloted ? 0.0 : 1.15;
      mech.hatchAngle += (targetHatch - mech.hatchAngle) * Math.min(1, dt * 8.0);
      mech.char.hatchPivot.rotation.x = mech.hatchAngle;
    }
    if (titan.unlocked) {
      const targetTH = titan.piloted ? 0.0 : 1.15;
      titan.hatchAngle += (targetTH - titan.hatchAngle) * Math.min(1, dt * 8.0);
      titan.char.hatchPivot.rotation.x = titan.hatchAngle;
    }

    let ix = joy.dx, iy = joy.dy;
    if (keys.KeyW || keys.ArrowUp) iy -= 1;
    if (keys.KeyS || keys.ArrowDown) iy += 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;

    const mag = Math.hypot(ix, iy);
    if (buildMode.active && mag > 0.05) {
      const nx = ix / Math.max(1, mag), ny = iy / Math.max(1, mag);
      const wx = (nx + ny) * 0.7071, wz = (ny - nx) * 0.7071;
      const panSpd = 26 * Math.max(0.8, buildMode.zoom * 0.65);
      buildMode.camTarget.x = Math.max(bonusIsland.cx - 38, Math.min(bonusIsland.cx + 36, buildMode.camTarget.x + wx * panSpd * dt));
      buildMode.camTarget.z = Math.max(bonusIsland.cz - 30, Math.min(bonusIsland.cz + 30, buildMode.camTarget.z + wz * panSpd * dt));
    }
    const moving = !buildMode.active && !mech.boarding && !titan.boarding && mag > 0.05;
    if (dronePenalty && dronePenalty.active) {
      const rdx = dronePenalty.posB.x - dronePenalty.posA.x;
      const rdz = dronePenalty.posB.z - dronePenalty.posA.z;
      const rlen = Math.max(1, Math.hypot(rdx, rdz));
      if (moving) {
        const nx = ix / Math.max(1, mag), ny = iy / Math.max(1, mag);
        const wx = (nx + ny) * 0.7071, wz = (ny - nx) * 0.7071;
        let proj = (wx * (rdx / rlen) + wz * (rdz / rlen));
        // Fallback so A/D or W/S always smoothly drives the rail even if perpendicular
        if (Math.abs(proj) < 0.18) proj = (Math.abs(ix) >= Math.abs(iy) ? ix : -iy) * 0.85;
        dronePenalty.t = Math.max(0, Math.min(1, dronePenalty.t + (proj * 10.5 * dt) / rlen));
        player.rotY = Math.atan2(rdx * (proj >= 0 ? 1 : -1), rdz * (proj >= 0 ? 1 : -1));
      }
      player.pos.x = dronePenalty.posA.x + rdx * dronePenalty.t;
      player.pos.z = dronePenalty.posA.z + rdz * dronePenalty.t;
      player.pos.y = getGroundHeight(player.pos.x, player.pos.z) + 1.05;
      if (typeof stepDronePenaltyShuttle === 'function') stepDronePenaltyShuttle();
    } else if (moving) {
      if (!state.hasMoved) { state.hasMoved = true; hintPillEl.classList.add('hidden'); }
      const nx = ix / Math.max(1, mag), ny = iy / Math.max(1, mag);
      const wx = (nx + ny) * 0.7071, wz = (ny - nx) * 0.7071;
      const pSpdMult = (personalBank && personalBank.robot) ? (1 + personalBank.robot.speed * 0.10) : 1;
      const moveSpeed = state.speed * footCarrySpeedMult() * pSpdMult;
      const prevX = player.pos.x, prevZ = player.pos.z;
      const tryX = prevX + wx * moveSpeed * dt;
      const tryZ = prevZ + wz * moveSpeed * dt;
      const lockedToLvl9 = titan.piloted || stacker.piloted;
      const canWalk = (x, z) => lockedToLvl9 ? isInsideTitanTerminal(x, z) : isPointWalkable(x, z);
      if (canWalk(tryX, tryZ)) {
        player.pos.x = tryX; player.pos.z = tryZ;
      } else if (canWalk(tryX, prevZ)) {
        player.pos.x = tryX;
      } else if (canWalk(prevX, tryZ)) {
        player.pos.z = tryZ;
      } else if (lockedToLvl9 && tryX > titanIsland.cx + titanIsland.w / 2 - 3.2 && player.warnCooldown <= 0) {
        player.warnCooldown = 1.8;
        sfxGateZero();
        spawnFloatText(new THREE.Vector3(player.pos.x, 6.2, player.pos.z), 'TOO MASSIVE FOR BRIDGE! EJECT [E] TO CROSS', '#fbbf24');
      }
      if (!lockedToLvl9) {
        resolveObstacles(player.pos, mech.piloted ? 0.65 : 0.42, prevX, prevZ, wx, wz);
      }

      const targetRot = Math.atan2(wx, wz);
      let diff = targetRot - player.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.rotY += diff * Math.min(1, dt * (lockedToLvl9 ? 7.5 : mech.piloted ? 10 : 15));
      player.walkCycle += dt * (titan.piloted ? 6.8 : mech.piloted ? 9.5 : 14);
      player.pos.y = getGroundHeight(player.pos.x, player.pos.z);
    }

    let nearestId = state.curIslandId;
    let bestD = Infinity;
    ISLANDS.forEach((isl) => {
      if (!isl.unlocked) return;
      const d = Math.hypot(player.pos.x - isl.cx, player.pos.z - isl.cz);
      if (d < bestD) { bestD = d; nearestId = isl.id; }
    });
    if (nearestId !== state.curIslandId) {
      state.curIslandId = nearestId;
      updateHUD();
      updateGoal();
    }

    if (titan.piloted) {
      titan.pos.copy(player.pos);
      titan.rotY = player.rotY;
      titan.char.root.position.copy(titan.pos);
      titan.char.root.rotation.y = titan.rotY;
      animateRobot(titan.char, moving, player.walkCycle, dt, 1.88, true);
    } else if (stacker.piloted) {
      stacker.pos.copy(player.pos);
      stacker.rotY = player.rotY;
      stacker.char.root.position.copy(stacker.pos);
      stacker.char.root.rotation.y = stacker.rotY;
      if (moving) stacker.char.wheels.forEach((w) => { w.rotation.x += dt * 7; });
      // Hyster 32 vertical mast carriage smoothly lifts when carrying a 40ft container!
      const targetLift = player.stack.length > 0 ? 3.55 : 2.1;
      stacker.char.liftY += (targetLift - stacker.char.liftY) * Math.min(1, dt * 5.5);
      stacker.char.carriageGroup.position.y = stacker.char.liftY;
      stacker.char.beacon.material.emissiveIntensity = 0.8 + Math.sin(now * 0.015) * 0.6;
    } else if (mech.piloted) {
      mech.pos.copy(player.pos);
      mech.rotY = player.rotY;
      mech.char.root.position.copy(mech.pos);
      mech.char.root.rotation.y = mech.rotY;
      animateRobot(mech.char, moving, player.walkCycle, dt, 1.88, true);
    } else if (!mech.boarding && !titan.boarding) {
      player.char.root.position.copy(player.pos);
      player.char.root.rotation.y = player.rotY;
      animateRobot(player.char, moving, player.walkCycle, dt, 0.78, false);
      if (mech.unlocked) animateRobot(mech.char, false, 0, dt, 1.88, true);
      if (titan.unlocked) animateRobot(titan.char, false, 0, dt, 1.88, true);
    }

    // Update LVL 9 Mega Container Press & Fixed STS Sea-Container Crane (32-Container Ship Loader!)
    if (megaPress && megaPress.unlocked) {
      if (megaPress.has1024 && megaPress.has4096 && megaPress.outItems.length < megaPress.maxOut) {
        megaPress.timer += dt;
        megaPress.model.ram.position.y = 3.8 - Math.sin(Math.min(1, megaPress.timer / 1.1) * Math.PI) * 1.9;
        if (megaPress.timer >= 1.1) {
          megaPress.timer = 0;
          megaPress.has1024 = false;
          megaPress.has4096 = false;
          megaPress.inLbl.sNode.textContent = '1024 ✗ · 4096 ✗';
          const cm = createBitMesh('container');
          const idx = megaPress.outItems.length;
          const dest = new THREE.Vector3(megaPress.outPos.x, 0.85 + idx * 1.65, megaPress.outPos.z);
          const entry = { kind: 'container', mesh: cm, ready: false };
          megaPress.outItems.push(entry);
          launchFlyItem(cm, new THREE.Vector3(megaPress.pos.x, 2.2, megaPress.pos.z), dest, 0.34, 2.2, () => {
            cm.position.copy(dest);
            cm.rotation.set(0, 0, 0);
            entry.ready = true;
          });
          sfxSimdBlast();
          spawnFloatText(new THREE.Vector3(megaPress.pos.x, 6.4, megaPress.pos.z), 'STAMPED 10× 40FT CONTAINER!', '#facc15');
        }
      } else {
        megaPress.model.ram.position.y += (3.8 - megaPress.model.ram.position.y) * Math.min(1, dt * 6);
      }
    }

    if (stsCrane) {
      const c = stsCrane;
      // Gentle ocean wave bob on ULCV
      if (!c.shipDeparted) {
        c.ship.position.y = c.shipHomePos.y + Math.sin(now * 0.0018) * 0.14;
      } else {
        c.shipAnimT += dt / 3.8;
        const p = Math.min(1, c.shipAnimT);
        c.ship.position.x = c.shipHomePos.x + p * p * 48;
        if (p >= 1) {
          while (c.shipCargoBay.children.length) c.shipCargoBay.remove(c.shipCargoBay.children[0]);
          c.ship.position.copy(c.shipHomePos);
          c.shipDeparted = false;
          c.shipAnimT = 0;
        }
      }

      if (c.phase === 'idle' && c.queue.length > 0 && !c.shipDeparted) {
        c.activeMesh = c.queue.shift();
        // Commercial ULCV bay grid: 4 Bays (along ship length) × 2 Rows (across beam) × 4 Tiers (bottom up for vessel trim)
        const slotIdx = c.loadedCount % 32;
        const bay = slotIdx % 4;
        const row = Math.floor(slotIdx / 4) % 2;
        const tier = Math.floor(slotIdx / 8);
        c.targetSlot = new THREE.Vector3(
          -4.8 + bay * 4.2,
          5.02 + tier * 1.62,
          (row - 0.5) * 2.15
        );
        c.phase = 'toPickup';
      } else if (c.phase === 'toPickup') {
        c.gantryX += (0 - c.gantryX) * Math.min(1, dt * 5.0);
        c.trolleyZ += (-2.4 - c.trolleyZ) * Math.min(1, dt * 6.0);
        if (Math.abs(c.gantryX) < 0.12 && Math.abs(c.trolleyZ + 2.4) < 0.14) {
          c.gantryX = 0; c.trolleyZ = -2.4;
          c.phase = 'lowering';
        }
      } else if (c.phase === 'lowering') {
        // Lower 40ft spreader onto container top corner castings on the quay apron
        c.spreaderY -= dt * 10.5;
        if (c.spreaderY <= -11.2) {
          c.spreaderY = -11.2;
          scene.remove(c.activeMesh);
          c.activeMesh.position.set(0, -0.96, 0);
          c.activeMesh.rotation.set(0, 0, 0);
          c.spreaderGroup.add(c.activeMesh);
          sfxMuxClick();
          c.phase = 'hoisting';
        }
      } else if (c.phase === 'hoisting') {
        // Hoist container clear of the 4-tier deck stack before translating gantry & trolley
        c.spreaderY += dt * 9.5;
        if (c.spreaderY >= -2.6) { c.spreaderY = -2.6; c.phase = 'toSlot'; }
      } else if (c.phase === 'toSlot') {
        // Translate crane gantry along quay rails to exact ship bay X & trolley along boom to exact ship row Z!
        const destX = c.targetSlot.x;
        const destZ = c.shipHomePos.z + c.targetSlot.z;
        c.gantryX += (destX - c.gantryX) * Math.min(1, dt * 3.8);
        c.trolleyZ += (destZ - c.trolleyZ) * Math.min(1, dt * 3.8);
        if (Math.abs(c.gantryX - destX) < 0.14 && Math.abs(c.trolleyZ - destZ) < 0.16) {
          c.gantryX = destX; c.trolleyZ = destZ;
          c.phase = 'placing';
        }
      } else if (c.phase === 'placing') {
        // Lower container straight down between cell guides into its exact Bay × Row × Tier slot!
        const dropY = -(13.0 - (c.shipHomePos.y + c.targetSlot.y + 0.96));
        c.spreaderY -= dt * 9.5;
        if (c.spreaderY <= dropY) {
          c.spreaderY = dropY;
          c.spreaderGroup.remove(c.activeMesh);
          c.activeMesh.position.copy(c.targetSlot);
          c.activeMesh.rotation.set(0, 0, 0);
          c.shipCargoBay.add(c.activeMesh);
          c.activeMesh = null;
          c.loadedCount += 1;
          ISLANDS[8].contractProg = Math.min(32, c.loadedCount);
          addCash(BIT_DEF['container'].value, new THREE.Vector3(c.pos.x + c.targetSlot.x, 8.5, c.pos.z + 12), false);
          sfxMuxClick();
          if (stsLabel) {
            stsLabel.tNode.textContent = `STS SEA-CONTAINER CRANE (${c.loadedCount} / 32)`;
            stsLabel.sNode.textContent = c.loadedCount >= 32 ? 'SHIP FULLY LOADED! (32/32) ★' : `${32 - c.loadedCount} Giant Containers Left`;
          }
          if (c.loadedCount >= 32 && !ISLANDS[8].mastered) {
            ISLANDS[8].mastered = true;
            c.shipDeparted = true;
            c.shipAnimT = 0;
            const b910 = unlockPads.find((u) => u.id === 'bridge910');
            if (b910 && !b910.done) b910.label.sNode.textContent = `$${Math.max(0, b910.cost - b910.paid).toLocaleString()}`;
            sfxFoghorn();
            setTimeout(() => triggerGameCompleted(), 900);
            spawnFloatText(new THREE.Vector3(c.pos.x, 12.0, c.pos.z + 10), '32/32 GIANT CONTAINERS LOADED! GAME COMPLETED! 🏆', '#fde047');
          }
          updateHUD();
          updateGoal();
          c.phase = 'retractHoist';
        }
      } else if (c.phase === 'retractHoist') {
        c.spreaderY += dt * 11.0;
        if (c.spreaderY >= -3.0) { c.spreaderY = -3.0; c.phase = 'returnToApron'; }
      } else if (c.phase === 'returnToApron') {
        c.gantryX += (0 - c.gantryX) * Math.min(1, dt * 4.5);
        c.trolleyZ += (-2.4 - c.trolleyZ) * Math.min(1, dt * 5.0);
        if (Math.abs(c.gantryX) < 0.16 && Math.abs(c.trolleyZ + 2.4) < 0.18) {
          c.gantryX = 0; c.trolleyZ = -2.4; c.spreaderY = -3.2;
          c.phase = 'idle';
        }
      }

      c.gantryGroup.position.x = c.gantryX;
      c.trolley.position.z = c.trolleyZ;
      c.spreaderGroup.position.y = c.spreaderY;
      const cableLen = Math.max(0.5, Math.abs(c.spreaderY));
      c.cables.forEach((cb) => {
        cb.scale.y = cableLen;
        cb.position.y = -cableLen / 2;
      });
    }

    const camFocusX = buildMode.active ? buildMode.camTarget.x : player.pos.x;
    const camFocusZ = buildMode.active ? buildMode.camTarget.z : player.pos.z;
    const camFocusY = buildMode.active ? 0 : (player.pos.y || 0);
    const desiredCamX = camFocusX + camOffset.x;
    const desiredCamY = camFocusY + camOffset.y;
    const desiredCamZ = camFocusZ + camOffset.z;
    camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, dt * 6.0);
    camera.position.y += (desiredCamY - camera.position.y) * Math.min(1, dt * 6.0);
    camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, dt * 6.0);
    camera.lookAt(camera.position.x - camOffset.x, camera.position.y - camOffset.y, camera.position.z - camOffset.z);

    dirLight.position.set(player.pos.x + 18, (player.pos.y || 0) + 36, player.pos.z + 16);
    dirLight.target.position.set(player.pos.x, player.pos.y || 0, player.pos.z);

    if (!mech.boarding) handleInteractions(player, true, dt);
    updateWobbleStack(player, dt);
    updateMachines(dt);
    if (typeof updateMoleSystem === 'function') updateMoleSystem(dt);
    if (typeof updateClicheAndMeeting === 'function') updateClicheAndMeeting(dt);
    updateConveyors(dt);
    updateGantryCranes(dt);
    updateBots(dt);
    updateBridges(dt);
    // Animate industrial transport vehicles at every shipping dock (rotors, props, ocean bob, departure/return)
    {
      const tWave = now * 0.0022;
      for (const dock of shipDocks) {
        const veh = dock.model && dock.model.vehicle;
        if (!veh) continue;
        veh.rotors.forEach((r, idx) => { r.rotation.y += dt * (idx % 2 === 0 ? 18 : -18); });
        veh.props.forEach((p) => { p.rotation.x += dt * 26; });
        if (veh.radars) veh.radars.forEach((rd) => { rd.rotation.y += dt * 2.4; });
        if (veh.escortHeli) {
          veh.escortHeli.position.y = 6.2 + Math.sin(tWave * 1.6) * 0.38;
          veh.escortHeli.rotation.y = Math.sin(tWave * 0.6) * 0.25;
        }

        if (veh.state === 'docked') {
          veh.group.position.copy(veh.homePos);
          veh.group.rotation.set(0, 0, 0);
          if (veh.isWater) {
            veh.group.position.y = veh.homePos.y + Math.sin(tWave + dock.islandId) * 0.14;
            veh.group.rotation.z = Math.sin(tWave * 0.8 + dock.islandId) * 0.025;
          }
        } else if (veh.state === 'departing') {
          veh.animT += dt / 2.2;
          const p = Math.min(1, veh.animT);
          const ease = p * p;
          if (veh.vType === 'heli') {
            veh.group.position.set(veh.homePos.x + ease * 16, veh.homePos.y + ease * 18, veh.homePos.z + ease * 6);
            veh.group.rotation.z = -ease * 0.22;
          } else if (veh.vType === 'plane') {
            veh.group.position.set(veh.homePos.x + ease * 36, veh.homePos.y + Math.max(0, (p - 0.35) / 0.65) * 16, veh.homePos.z);
            veh.group.rotation.z = Math.max(0, (p - 0.3) * 0.35);
          } else {
            veh.group.position.set(veh.homePos.x + ease * 32, veh.homePos.y, veh.homePos.z);
          }
          if (p >= 1) {
            // Clear delivered cargo bay and bring in a fresh empty vehicle!
            while (veh.cargoMeshes.length) veh.cargoBay.remove(veh.cargoMeshes.pop());
            veh.state = 'arriving';
            veh.animT = 0;
          }
        } else if (veh.state === 'arriving') {
          veh.animT += dt / 1.8;
          const p = Math.min(1, veh.animT);
          const inv = (1 - p) * (1 - p);
          if (veh.vType === 'heli') {
            veh.group.position.set(veh.homePos.x - inv * 12, veh.homePos.y + inv * 16, veh.homePos.z);
            veh.group.rotation.z = inv * 0.14;
          } else if (veh.vType === 'plane') {
            veh.group.position.set(veh.homePos.x - inv * 32, veh.homePos.y + inv * 10, veh.homePos.z);
            veh.group.rotation.z = -inv * 0.15;
          } else {
            veh.group.position.set(veh.homePos.x - inv * 28, veh.homePos.y, veh.homePos.z);
          }
          if (p >= 1) {
            veh.state = 'docked';
            veh.animT = 0;
            refreshDockLabels();
            spawnFloatText(new THREE.Vector3(dock.pos.x, 3.1, dock.pos.z + 2.5), `${VEHICLE_LABELS[dock.vehicleType] || 'TRANSPORT'} READY!`, '#34d399');
          }
        }
      }
    }

    // Gently pulse bloom halos on high-value glowing blocks (clean up removed sprites)
    const tSec = now * 0.004;
    for (let i = glowHalos.length - 1; i >= 0; i--) {
      const h = glowHalos[i];
      if (!h.sprite.parent || !h.sprite.parent.parent) {
        glowHalos.splice(i, 1);
        continue;
      }
      const m = 1 + Math.sin(tSec + h.phase) * 0.14;
      h.sprite.scale.set(h.baseScale * m, (h.isWide ? h.baseScale * 0.58 : h.baseScale) * m, 1);
    }

    for (let i = flyItems.length - 1; i >= 0; i--) {
      const f = flyItems[i];
      f.t += dt / f.dur;
      const p = Math.min(1, f.t);
      f.mesh.position.lerpVectors(f.start, f.end, p);
      f.mesh.position.y += Math.sin(p * Math.PI) * f.arc;
      if (f.loopRadius > 0) {
        const ang = p * Math.PI * 2;
        const env = Math.sin(p * Math.PI);
        f.mesh.position.x += Math.sin(ang) * f.loopRadius * env;
        f.mesh.position.z += Math.cos(ang) * f.loopRadius * 0.65 * env;
      }
      f.mesh.rotation.y += dt * 8;
      f.mesh.rotation.x += dt * 4;
      if (p >= 1) { flyItems.splice(i, 1); if (f.onDone) f.onDone(); }
    }

    // Dynamic Active-Contract Guidance Glow: highlight the exact machine & loading pads needed right now!
    {
      const activeC = getActiveContract(state.curIslandId);
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0075);
      const wave = (now * 0.0014) % 1;

      function setPadHighlight(padObj, on) {
        if (!padObj) return;
        if (on) {
          padObj.pulseRing.scale.setScalar(1 + wave * 0.42);
          padObj.pulseMat.opacity = (1 - wave) * 0.9;
          padObj.glowSprMat.opacity = 0.34 + pulse * 0.38;
          padObj.ring.scale.setScalar(1 + pulse * 0.07);
        } else {
          padObj.pulseMat.opacity = 0;
          padObj.glowSprMat.opacity = 0;
          padObj.ring.scale.setScalar(1);
        }
      }

      for (const m of machines) {
        const isDesired = !!(activeC && m.islandId === state.curIslandId && m.produces && m.produces.some((k) => activeC.accept.includes(k)));
        if (m.unlocked && isDesired) {
          if (m.model.glowMats) {
            m.model.glowMats.forEach((mat) => { mat.emissiveIntensity = 0.55 + pulse * 0.95; });
          }
          if (m.beaconGlow) {
            m.beaconGlow.mat.opacity = 0.28 + pulse * 0.34;
            const bs = m.beaconGlow.baseScale * (0.95 + pulse * 0.22);
            m.beaconGlow.sprite.scale.set(bs, bs, 1);
          }
          const hasReadyTarget = m.outItems.some((o) => o.ready && activeC.accept.includes(o.kind));
          setPadHighlight(m.inPad, m.inQueue.length < 16);
          setPadHighlight(m.inAPad, m.slotA === null);
          setPadHighlight(m.inBPad, m.slotB === null);
          setPadHighlight(m.simdFeedPad, m.simdLanes.some((x) => x === null));
          setPadHighlight(m.outPad, hasReadyTarget);
        } else {
          if (m.model.glowMats) {
            m.model.glowMats.forEach((mat) => { mat.emissiveIntensity = 0.35; });
          }
          if (m.beaconGlow) m.beaconGlow.mat.opacity = 0;
          setPadHighlight(m.inPad, false);
          setPadHighlight(m.inAPad, false);
          setPadHighlight(m.inBPad, false);
          setPadHighlight(m.simdFeedPad, false);
          setPadHighlight(m.outPad, false);
        }
      }
      // Also highlight matching Laydown Yard bays on LVL 8 when carrying a matching block!
      if (state.curIslandId === 7) {
        for (const bay of laydownBays) {
          const wantIt = bay.items.length < bay.qty && player.stack.some((it) => BIT_DEF[it.kind].num === bay.num);
          setPadHighlight(bay.pad, wantIt);
        }
      }
    }

    renderer.render(scene, camera);

    const vw = window.innerWidth, vh = window.innerHeight;
    const curPlayerY = (player && player.pos && Number.isFinite(player.pos.y)) ? player.pos.y : 0;
    for (const lbl of worldLabels) {
      if (!lbl.visible || Math.abs((lbl.pos.y || 0) - curPlayerY) > 8.5) { lbl.el.style.display = 'none'; continue; }
      const sc = projectToScreen(lbl.pos);
      // Keep world labels cleanly out of the top HUD safe-zone and viewport edges
      if (sc.x < 36 || sc.x > vw - 36 || sc.y < 106 || sc.y > vh - 26) {
        lbl.el.style.display = 'none';
        continue;
      }
      lbl.el.style.display = 'block';
      lbl.el.style.left = `${sc.x}px`;
      lbl.el.style.top = `${sc.y}px`;
    }

    // Vacuum physical cash bundles into player (or auto-bank after 20s so idle income is never lost)
    for (let i = cashBundles.length - 1; i >= 0; i--) {
      const b = cashBundles[i];
      b.age += dt;
      if (!b.ready) continue;
      if (!b.vacuuming) {
        const dPlayer = dist2D(b.pos, player.pos);
        if (dPlayer < 4.4 || b.age > 20.0) {
          b.vacuuming = true;
          b.vacT = 0;
          b.vacStart.copy(b.mesh.position);
        } else {
          b.mesh.position.y = b.pos.y + Math.sin(now * 0.005 + i) * 0.05;
        }
      } else {
        b.vacT += dt / 0.22;
        const p = Math.min(1, b.vacT);
        const e = p * p;
        const py = (player.pos.y || 0) + 1.4;
        b.mesh.position.set(
          b.vacStart.x + (player.pos.x - b.vacStart.x) * e,
          b.vacStart.y + (py - b.vacStart.y) * e + Math.sin(p * Math.PI) * 1.15,
          b.vacStart.z + (player.pos.z - b.vacStart.z) * e
        );
        b.mesh.rotation.y += dt * 14;
        if (p >= 1) {
          scene.remove(b.mesh);
          cashBundles.splice(i, 1);
          state.cash += b.value;
          state.totalEarned += b.value;
          if (coop.room) coopSend({ kind: 'cash_delta', delta: b.value });
          sfxCoin(Math.min(8, state.comboCount + 1), player.pos);
          spawnFloatText(new THREE.Vector3(player.pos.x, (player.pos.y || 0) + 2.3, player.pos.z), `+$${b.value.toLocaleString()}`, '#4ade80');
          updateHUD();
        }
      }
    }

    // Animate Laser-Grid Slicer beams on spawners
    for (let i = 0; i < spawners.length; i++) {
      const sm = spawners[i].model;
      if (sm && sm.userData && sm.userData.laserBar) {
        const sweep = Math.sin(now * 0.0055 + sm.userData.laserPhase) * 0.42;
        sm.userData.laserBar.position.y = 0.92 + sweep;
        sm.userData.laserBeam.material.opacity = 0.16 + Math.abs(Math.cos(now * 0.009 + sm.userData.laserPhase)) * 0.22;
      }
    }

    // Animate Overhead Claw-Grabber Gantries (reach -> dip -> grab slab -> carry over laser slicer -> release)
    for (let i = 0; i < clawGantries.length; i++) {
      const c = clawGantries[i];
      c.t = (c.t + dt) % 5.6;
      const t = c.t;
      if (t < 1.2) {
        // Dip down over water/intake & open jaws
        const k = t / 1.2;
        c.trolley.position.x = -3.4;
        c.clawHead.position.y = -2.2 - Math.sin(k * Math.PI) * 2.2;
        c.slab.visible = k > 0.55;
        c.jawL.rotation.z = k > 0.55 ? 0.12 : 0.42;
        c.jawR.rotation.z = k > 0.55 ? -0.12 : -0.42;
      } else if (t < 2.8) {
        // Swing slab across gantry beam toward laser slicer
        const k = (t - 1.2) / 1.6;
        c.trolley.position.x = -3.4 + k * 5.2;
        c.clawHead.position.y = -2.2;
        c.slab.visible = true;
        c.jawL.rotation.z = 0.12; c.jawR.rotation.z = -0.12;
      } else if (t < 3.9) {
        // Drop slab into laser slicer & open claws
        const k = (t - 2.8) / 1.1;
        c.trolley.position.x = 1.8;
        c.clawHead.position.y = -2.2 - Math.sin(k * Math.PI) * 1.4;
        c.slab.visible = k < 0.45;
        c.jawL.rotation.z = k < 0.45 ? 0.12 : 0.46;
        c.jawR.rotation.z = k < 0.45 ? -0.12 : -0.46;
      } else {
        // Return trolley to pickup side
        const k = (t - 3.9) / 1.7;
        c.trolley.position.x = 1.8 - k * 5.2;
        c.clawHead.position.y = -2.2;
        c.slab.visible = false;
      }
      const cLen = Math.max(0.6, Math.abs(c.clawHead.position.y));
      c.cable.scale.y = cLen / 2.4;
      c.cable.position.y = -cLen / 2;
    }

    // Animate Golden Construction Light-Beam Bursts
    for (let i = buildBursts.length - 1; i >= 0; i--) {
      const bb = buildBursts[i];
      bb.t += dt / bb.dur;
      const p = Math.min(1, bb.t);
      bb.pillar.scale.set(1 - p * 0.85, 1 + p * 0.25, 1 - p * 0.85);
      bb.pillar.material.opacity = (1 - p) * 0.72;
      bb.ring.scale.setScalar(1 + p * 2.4);
      bb.ring.material.opacity = (1 - p) * 0.9;
      bb.sparks.forEach((sp) => {
        sp.position.x += sp.userData.vx * dt;
        sp.position.y += sp.userData.vy * dt;
        sp.position.z += sp.userData.vz * dt;
        sp.userData.vy -= 14 * dt;
        sp.scale.setScalar(Math.max(0.01, 1 - p));
      });
      if (p >= 1) {
        scene.remove(bb.group);
        buildBursts.splice(i, 1);
      }
    }

    // Animate Slam-In Squash-and-Stretch Bounces
    for (let i = slamAnims.length - 1; i >= 0; i--) {
      const sa = slamAnims[i];
      sa.t += dt / sa.dur;
      const p = Math.min(1, sa.t);
      if (p < 0.55) {
        const drop = 1 - Math.pow(p / 0.55, 2);
        sa.obj.position.y = sa.baseY + drop * 3.4;
        sa.obj.scale.set(0.92, 1.12, 0.92);
      } else {
        const b = (p - 0.55) / 0.45;
        const squash = Math.sin(b * Math.PI) * 0.2;
        sa.obj.position.y = sa.baseY;
        sa.obj.scale.set(1 + squash, 1 - squash * 0.85, 1 + squash);
      }
      if (p >= 1) {
        sa.obj.position.y = sa.baseY;
        sa.obj.scale.set(1, 1, 1);
        slamAnims.splice(i, 1);
      }
    }

    // Update BITWISE SORTING YARD (Continuous Auto-Feed Hopper, Bitwise Diverters, Zero Bin, Grab-Arm Crane, Robots/Forklifts/Drones)
    if (ISLANDS[9].unlocked) {
      if (!reclaim.pileSeeded) seedGiantPile();
      updateReclaimYard(dt);
    }
    if (typeof updateMemoryWarehouse === 'function') updateMemoryWarehouse(dt);
    if (typeof updateAgrarianEra === 'function') updateAgrarianEra(dt);
    tickYardBlocksCoopSync(dt);
    updateCoopMultiplayer(dt);
    renderFactoryMinimap(dt);
    autoSaveTimer += dt;
    if (autoSaveTimer >= 8.0) {
      autoSaveTimer = 0;
      saveGameStateBPN1();
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.t += dt;
      const p = ft.t / ft.dur;
      if (p >= 1) { ft.el.remove(); floatingTexts.splice(i, 1); continue; }
      ft.pos.y += dt * 1.45;
      const sc = projectToScreen(ft.pos);
      const cx = Math.max(96, Math.min(vw - 96, sc.x));
      const cy = Math.max(114, Math.min(vh - 34, sc.y));
      ft.el.style.left = `${cx}px`;
      ft.el.style.top = `${cy}px`;
      ft.el.style.opacity = String(1 - p * p);
    }
  }

  /* =========================================================================
     CONSOLE DEBUG COMMANDS (maxLevel(), bitFactoryDebug.*)
     ========================================================================= */
  function debugUnlockPadsUpTo(maxIslandIdx, includeRepeatable = true) {
    // Pass multiple times so chained pads revealed by earlier unlocks also trigger
    for (let pass = 0; pass < 25; pass++) {
      let progressed = false;
      for (const pad of unlockPads) {
        if (pad.done) continue;
        if (pad.islandId > maxIslandIdx) continue;
        if (pad.repeatable && !includeRepeatable) continue;
        // Skip bridge leading past target level
        if (pad.id === 'bridge89' && maxIslandIdx < 8) continue;
        if (pad.id === 'bridge910' && maxIslandIdx < 9) continue;
        if (/^bridge\d\d$/.test(pad.id)) {
          const destIdx = Number(pad.id.slice(-1)) - 1;
          if (destIdx > maxIslandIdx) continue;
        }
        pad.paid = pad.cost;
        if (!pad.repeatable) {
          pad.done = true;
          setPadVisibility(pad, false);
        }
        try { pad.onUnlock(); } catch (err) { console.warn('[bitFactoryDebug] pad unlock warning:', pad.id, err); }
        progressed = true;
      }
      if (!progressed) break;
    }
  }

  function debugTeleportToIsland(levelNum = ACTIVE_LEVEL_IDS.length) {
    const posIdx = Math.max(0, Math.min(ACTIVE_LEVEL_IDS.length - 1, Math.floor(Number(levelNum) || ACTIVE_LEVEL_IDS.length) - 1));
    const idx = ACTIVE_LEVEL_IDS[posIdx];
    if (mech.active || titan.active || stacker.active) ejectActiveVehicle();
    const isl = ISLANDS[idx];
    player.pos.set(isl.cx, isl.y || 0, isl.cz + 2);
    player.char.root.position.copy(player.pos);
    state.curIslandId = idx;
    updateHUD();
    updateGoal();
    return `Teleported to ${isl.badge}: ${isl.name}`;
  }

  function debugLevelUp(targetLevel = ACTIVE_LEVEL_IDS.length, opts = {}) {
    const lvl = Math.max(1, Math.min(ACTIVE_LEVEL_IDS.length, Math.floor(Number(targetLevel) || ACTIVE_LEVEL_IDS.length)));
    const targetIdx = ACTIVE_LEVEL_IDS[lvl - 1];
    const cashFloor = opts.cash !== undefined ? Number(opts.cash) : 10000000;
    if (mech.active || titan.active || stacker.active) ejectActiveVehicle();

    for (let k = 0; k < lvl; k++) {
      const id = ACTIVE_LEVEL_IDS[k];
      const isl = ISLANDS[id];
      if (!isl.unlocked) {
        openBridgeAndIsland(BRIDGE_BY_ISLAND[id], id, true);
      }
      if (k < lvl - 1) {
        isl.mastered = true;
        isl.contractIdx = isl.contracts.length;
        isl.contractProg = 0;
      }
    }
    state.maxUnlockedIsland = Math.max(state.maxUnlockedIsland, targetIdx);

    Object.keys(BIT_DEF).forEach((k) => state.discovered.add(k));
    state.cash = Math.max(state.cash, cashFloor);
    state.totalEarned = Math.max(state.totalEarned, state.cash);

    debugUnlockPadsUpTo(targetIdx, opts.maxUpgrades !== false);

    refreshDockLabels();
    refreshSkillPadLabels();
    updateHUD();
    updateGoal();

    if (opts.teleport !== false) {
      debugTeleportToIsland(lvl);
    }

    const msg = `[BIT FACTORY DEBUG] Leveled up to LVL ${lvl} (${ISLANDS[targetIdx].name}) | Cash: $${Math.floor(state.cash).toLocaleString()} | Mult: ×${globalMult().toFixed(1)}`;
    console.log(msg);
    return msg;
  }

  function debugMaxLevel(opts = {}) {
    return debugLevelUp(ISLANDS.length, opts);
  }

  function debugGiveCash(amount = 1000000) {
    const amt = Number(amount) || 0;
    state.cash += amt;
    if (amt > 0) state.totalEarned += amt;
    updateHUD();
    const msg = `[BIT FACTORY DEBUG] Cash is now $${Math.floor(state.cash).toLocaleString()}`;
    console.log(msg);
    return msg;
  }

  function sendBlockToSpoilPit(kind, fromPos) {
    const def = BIT_DEF[kind];
    const isZero = !def || def.num === 0 || kind === 'and0' || kind === 'xor0';
    const sb = reclaim.spoilBounds;
    if (isZero) {
      // Zeros belong in the Zero Bin! Consume cleanly & count toward passing!
      const zMesh = createBitMesh(kind);
      const dest = new THREE.Vector3(sb.cx, 0.45, sb.cz);
      reclaim.zerosBinned += 1;
      launchFlyItem(zMesh, fromPos, dest, 0.28, 1.6, () => {
        scene.remove(zMesh);
        sfxGateOk(reclaim.spoilPos);
        if (reclaim.spoilLabel) reclaim.spoilLabel.tNode.textContent = `ZERO BIN & DUMP BUNKER (${reclaim.zerosBinned} binned · ${reclaim.spoilItems.length} unsorted)`;
        checkReclaimPass();
        updateGoal();
      });
      return;
    }
    // Unsorted non-zero block tumbles physically into the large Dump Bunker with gravity & avalanche pile physics!
    const spoilMesh = createBitMesh(kind);
    const startP = fromPos ? fromPos.clone() : new THREE.Vector3(reclaim.spoilPos.x + 1.4, 1.2, reclaim.spoilPos.z);
    startP.y = Math.max(startP.y, 1.35);
    spoilMesh.position.copy(startP);
    scene.add(spoilMesh);
    const spMass = blockPhysicsMass(kind);
    const spEntry = {
      kind,
      mass: spMass,
      escaped: false,
      mesh: spoilMesh,
      pos: startP,
      vel: new THREE.Vector3((-3.6 - Math.random() * 2.4) / Math.pow(spMass, 0.25), 2.1 + Math.random() * 1.2, (Math.random() - 0.5) * 4.0),
      rot: new THREE.Vector3(Math.random() * 0.4, Math.random() * Math.PI * 2, Math.random() * 0.4),
      angVel: new THREE.Vector3((Math.random() - 0.5) * 5.0, (Math.random() - 0.5) * 4.0, (Math.random() - 0.5) * 5.0),
      settled: false,
      sleepT: 0,
      age: 0,
      ready: false,
    };
    reclaim.spoilItems.push(spEntry);
    // Cap extreme runaway bunker overflow cleanly at 160 physical blocks
    if (reclaim.spoilItems.length > 160) {
      const oldest = reclaim.spoilItems.shift();
      if (oldest && oldest.mesh) scene.remove(oldest.mesh);
    }
    if (reclaim.spoilLabel) reclaim.spoilLabel.tNode.textContent = `ZERO BIN & DUMP BUNKER (${reclaim.zerosBinned} binned · ${reclaim.spoilItems.length} unsorted)`;
  }

  function blockPhysicsMass(kind) {
    const def = BIT_DEF[kind];
    const n = Math.max(1, (def && def.num) || 1);
    // Higher numbers are physically heavier and harder to push: 1 -> 1.0, 8 -> 3.16, 64 -> 5.32, 255 -> 6.76, 1024 -> 8.20
    return 1.0 + Math.log2(n) * 0.72;
  }

  function wakeSpoilBlocksNear(px, pz, py, radius = 2.0) {
    for (const b of reclaim.spoilItems) {
      if (!b.settled) continue;
      if (Math.abs(b.pos.x - px) < radius && Math.abs(b.pos.z - pz) < radius && b.pos.y >= py - 0.5) {
        b.settled = false;
        b.sleepT = 0;
      }
    }
  }

  function spawnLooseYardBlock(kind, pos, vel) {
    const mesh = createBitMesh(kind);
    mesh.position.copy(pos);
    scene.add(mesh);
    const spEntry = {
      kind,
      mass: blockPhysicsMass(kind),
      escaped: true,
      mesh,
      pos: pos.clone(),
      vel: vel ? vel.clone() : new THREE.Vector3((Math.random() - 0.5) * 3.0, 1.4, (Math.random() - 0.5) * 3.0),
      rot: new THREE.Vector3(Math.random() * 0.4, Math.random() * Math.PI * 2, Math.random() * 0.4),
      angVel: new THREE.Vector3((Math.random() - 0.5) * 4.5, (Math.random() - 0.5) * 4.0, (Math.random() - 0.5) * 4.5),
      settled: false,
      sleepT: 0,
      age: 0.6,
      ready: true,
    };
    reclaim.spoilItems.push(spEntry);
    if (reclaim.spoilItems.length > 180) {
      const oldest = reclaim.spoilItems.shift();
      if (oldest && oldest.mesh) scene.remove(oldest.mesh);
    }
    return spEntry;
  }

  function updateSpoilPitPhysics(dt) {
    const items = reclaim.spoilItems;
    if (items.length === 0) return;
    const sb = reclaim.spoilBounds;
    const stepDt = Math.min(dt, 0.04);
    const minDist = 0.88;
    const minDistSq = minDist * minDist;
    const minX = sb.cx - sb.halfX, maxX = sb.cx + sb.halfX;
    const minZ = sb.cz - sb.halfZ, maxZ = sb.cz + sb.halfZ;
    const yardMinX = bonusIsland.cx - bonusIsland.w * 0.5 + 1.8;
    const yardMaxX = bonusIsland.cx + bonusIsland.w * 0.5 - 1.8;
    const yardMinZ = bonusIsland.cz - bonusIsland.d * 0.5 + 1.8;
    const yardMaxZ = bonusIsland.cz + bonusIsland.d * 0.5 - 1.8;

    for (let i = items.length - 1; i >= 0; i--) {
      const a = items[i];
      if (!a.mass) a.mass = blockPhysicsMass(a.kind);
      if (!a.pos) a.pos = a.mesh ? a.mesh.position.clone() : new THREE.Vector3();
      if (!a.vel) a.vel = new THREE.Vector3();
      if (!a.rot) a.rot = new THREE.Vector3();
      if (!a.angVel) a.angVel = new THREE.Vector3();
      if (typeof a.age !== 'number') a.age = 1.0;
      a.age += stepDt;
      if (a.age > 0.55) a.ready = true;
      if (a.settled) continue;

      const invA = 1.0 / a.mass;
      // Gravity + integration
      a.vel.y -= 22.0 * stepDt;
      a.pos.x += a.vel.x * stepDt;
      a.pos.y += a.vel.y * stepDt;
      a.pos.z += a.vel.z * stepDt;

      a.rot.x += a.angVel.x * stepDt;
      a.rot.y += a.angVel.y * stepDt;
      a.rot.z += a.angVel.z * stepDt;

      let supported = false;
      // Floor collision with mass-scaled friction (heavy numbers grip harder & stop sooner; light numbers skid further!)
      if (a.pos.y <= sb.floorY) {
        a.pos.y = sb.floorY;
        if (a.vel.y < -1.2) a.vel.y = -a.vel.y * 0.14;
        else a.vel.y = 0;
        const floorDrag = Math.max(0.68, 0.90 - (a.mass - 1.0) * 0.028);
        a.vel.x *= floorDrag;
        a.vel.z *= floorDrag;
        a.angVel.multiplyScalar(0.74);
        a.rot.x *= 0.84;
        a.rot.z *= 0.84;
        supported = true;
      }

      // Bunker walls: North, West, and South corner wing walls contain blocks; South ramp doorway (|x-cx| < 2.95) is WIDE OPEN!
      if (!a.escaped) {
        if (a.pos.x < minX) { a.pos.x = minX; a.vel.x = Math.abs(a.vel.x) * 0.22; }
        else if (a.pos.x > maxX && a.age > 0.28) {
          // Low East lip: strong push can shove blocks over onto the yard floor!
          if (a.vel.x > 4.2 || a.pos.y > sb.floorY + 0.35) {
            a.escaped = true;
          } else {
            a.pos.x = maxX; a.vel.x = -Math.abs(a.vel.x) * 0.22;
          }
        }
        if (a.pos.z < minZ) { a.pos.z = minZ; a.vel.z = Math.abs(a.vel.z) * 0.22; }
        else if (a.pos.z > maxZ) {
          if (Math.abs(a.pos.x - sb.cx) <= 2.95) {
            // Rolled or pushed cleanly out the open South drive-in ramp!
            if (a.pos.z > maxZ + 0.2) a.escaped = true;
          } else {
            a.pos.z = maxZ; a.vel.z = -Math.abs(a.vel.z) * 0.22;
          }
        }
      } else {
        // Free on Sorting Yard floor! Keep within Sorting Yard island boundaries
        if (a.pos.x < yardMinX) { a.pos.x = yardMinX; a.vel.x = Math.abs(a.vel.x) * 0.25; }
        else if (a.pos.x > yardMaxX) { a.pos.x = yardMaxX; a.vel.x = -Math.abs(a.vel.x) * 0.25; }
        if (a.pos.z < yardMinZ) { a.pos.z = yardMinZ; a.vel.z = Math.abs(a.vel.z) * 0.25; }
        else if (a.pos.z > yardMaxZ) { a.pos.z = yardMaxZ; a.vel.z = -Math.abs(a.vel.z) * 0.25; }

        // If bulldozed onto a ground conveyor belt cell, smoothly feed it onto the conveyor!
        if (a.pos.y <= sb.floorY + 0.45 && Math.hypot(a.vel.x, a.vel.z) > 0.35) {
          const gc = Math.round((a.pos.x - GRID_X0) / GRID_CELL);
          const gr = Math.round((a.pos.z - GRID_Z0) / GRID_CELL);
          if (gc >= 1 && gc < GRID_COLS - 1 && gr >= 0 && gr < GRID_ROWS) {
            const tile = reclaim.gridTiles.get(gridKey(gc, gr));
            if (tile && tile.type !== 'ramp_up' && tile.type !== 'ramp_dn') {
              const occupied = reclaim.lineItems.some((li) => !li.elevated && li.col === gc && li.row === gr);
              if (!occupied) {
                const wp = cellWorldPos(gc, gr);
                const bm = createBitMesh(a.kind);
                bm.position.set(wp.x, 0.72, wp.z);
                scene.add(bm);
                reclaim.lineItems.push({ kind: a.kind, col: gc, row: gr, dir: (tile.dir | 0) & 3, progress: 0.4, elevated: false, stalled: false, mesh: bm });
                if (a.mesh) scene.remove(a.mesh);
                items.splice(i, 1);
                if (reclaim.spoilLabel) reclaim.spoilLabel.tNode.textContent = `ZERO BIN & DUMP BUNKER (${reclaim.zerosBinned} binned · ${reclaim.spoilItems.length} unsorted)`;
                continue;
              }
            }
          }
        }
      }

      // Mass-weighted rigid-body collisions, push-chain propagation & angle-of-repose lumping/spreading!
      for (let j = 0; j < items.length; j++) {
        if (i === j) continue;
        const b = items[j];
        if (!b.mass) b.mass = blockPhysicsMass(b.kind);
        const dx = a.pos.x - b.pos.x;
        const dy = a.pos.y - b.pos.y;
        const dz = a.pos.z - b.pos.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq >= minDistSq || dSq < 1e-6) continue;
        const dist = Math.sqrt(dSq);
        const overlap = minDist - dist;
        const nx = dx / dist, ny = dy / dist, nz = dz / dist;
        const invB = 1.0 / b.mass;
        const invSum = invA + invB;

        const rvx = a.vel.x - b.vel.x;
        const rvy = a.vel.y - b.vel.y;
        const rvz = a.vel.z - b.vel.z;
        const vn = rvx * nx + rvy * ny + rvz * nz;

        // Wake resting blocks when struck by moving blocks so pushes cascade realistically through a pile!
        if (b.settled && vn < -0.35) {
          b.settled = false;
          b.sleepT = 0;
        }

        // Mass-weighted position separation (heavy blocks barely budge when hit by light blocks!)
        if (b.settled) {
          a.pos.x += nx * overlap;
          a.pos.y += ny * overlap;
          a.pos.z += nz * overlap;
        } else {
          const shareA = invA / invSum;
          const shareB = invB / invSum;
          a.pos.x += nx * overlap * shareA;
          a.pos.y += ny * overlap * shareA;
          a.pos.z += nz * overlap * shareA;
          b.pos.x -= nx * overlap * shareB;
          b.pos.y -= ny * overlap * shareB;
          b.pos.z -= nz * overlap * shareB;
        }

        // Landing on top of another block: support + mass-dependent avalanche lumping & base spreading!
        if (ny > 0.28) {
          supported = true;
          if (a.vel.y < 0) a.vel.y *= -0.10;
          const hDist = Math.hypot(dx, dz);
          if (hDist > 0.14 && hDist < 0.86) {
            // Light blocks slide off and spread wide; heavy numbers form steeper stubborn lumps!
            const slideA = (6.8 / Math.sqrt(a.mass)) * stepDt;
            const sNx = dx / hDist, sNz = dz / hDist;
            a.vel.x += sNx * slideA;
            a.vel.z += sNz * slideA;
            a.angVel.x += sNz * 2.2 * stepDt;
            a.angVel.z -= sNx * 2.2 * stepDt;
            // Subtle outward base spread reaction on supporting block if lighter
            if (!b.settled) {
              const reactB = (2.2 * (a.mass / (a.mass + b.mass)) / Math.sqrt(b.mass)) * stepDt;
              b.vel.x -= sNx * reactB;
              b.vel.z -= sNz * reactB;
            }
          } else {
            a.vel.x *= 0.84;
            a.vel.z *= 0.84;
            a.angVel.multiplyScalar(0.76);
          }
        } else if (vn < 0) {
          // Mass-weighted lateral momentum transfer + slight lateral fanning so piles spread out when pushed!
          const restitution = 0.20;
          const jImp = -(1 + restitution) * vn / invSum;
          a.vel.x += jImp * invA * nx;
          a.vel.z += jImp * invA * nz;
          if (!b.settled) {
            b.vel.x -= jImp * invB * nx;
            b.vel.z -= jImp * invB * nz;
            // Gentle tangential scatter when plowing into a lump
            const tx = -nz, tz = nx;
            const sideSign = ((i + j) % 2 === 0) ? 1 : -1;
            const fan = Math.min(2.2, Math.abs(vn) * 0.24) * invB * sideSign;
            b.vel.x += tx * fan;
            b.vel.z += tz * fan;
            b.angVel.y += sideSign * 1.4 * invB;
          }
        }
      }

      // Apply transform to 3D mesh
      a.mesh.position.copy(a.pos);
      a.mesh.rotation.set(a.rot.x, a.rot.y, a.rot.z);

      const speed = Math.hypot(a.vel.x, a.vel.y, a.vel.z);
      if (supported && speed < 0.24) {
        a.sleepT += stepDt;
        if (a.sleepT >= 0.35) {
          a.settled = true;
          a.ready = true;
          a.vel.set(0, 0, 0);
          a.angVel.set(0, 0, 0);
        }
      } else {
        a.sleepT = 0;
      }
    }
  }

  const CLOG_PILE_CAP = 48;
  function clogSlotPosition(basePos, idx) {
    // 3x3 base mound -> 2x2 mid -> towering chaotic 3D pile up to 48 blocks!
    let rem = idx, layer = 0;
    while (layer < 12) {
      const dim = layer < 2 ? 3 : layer < 5 ? 2 : 1;
      const capL = dim * dim;
      if (rem < capL) {
        const gx = rem % dim;
        const gz = Math.floor(rem / dim);
        const span = (dim - 1) * 0.5;
        const ox = (gx - span) * 0.88 + (((idx * 17) % 5) - 2) * 0.09;
        const oz = (gz - span) * 0.88 + (((idx * 29) % 5) - 2) * 0.09;
        return new THREE.Vector3(basePos.x + ox, 0.36 + layer * 0.50, basePos.z + oz);
      }
      rem -= capL;
      layer += 1;
    }
    return new THREE.Vector3(basePos.x, 6.4 + (idx % 5) * 0.42, basePos.z);
  }

  function addBlockToClogPile(col, row, kind, fromPos) {
    const c = Math.max(0, Math.min(GRID_COLS - 1, col));
    const r = Math.max(0, Math.min(GRID_ROWS - 1, row));
    const key = gridKey(c, r);
    let pile = reclaim.clogPiles.get(key);
    if (!pile) {
      const wp = cellWorldPos(c, r);
      const lbl = createWorldLabel(
        new THREE.Vector3(wp.x, 2.7, wp.z),
        'CLOG PILE (1)',
        'Spilled! Connect belt or scoop!',
        'portal'
      );
      pile = { col: c, row: r, pos: wp, items: [], label: lbl };
      reclaim.clogPiles.set(key, pile);
    }
    const mesh = createBitMesh(kind);
    const idx = pile.items.length;
    const dest = clogSlotPosition(pile.pos, idx);
    const rotY = ((idx * 1.37) % (Math.PI * 2));
    const entry = { kind, mesh, ready: false };
    pile.items.push(entry);
    launchFlyItem(mesh, fromPos, dest, 0.28, 1.4, () => {
      mesh.position.copy(dest);
      mesh.rotation.set(((idx % 3) - 1) * 0.14, rotY, (((idx + 1) % 3) - 1) * 0.12);
      entry.ready = true;
    });
    if (pile.label) pile.label.tNode.textContent = `CLOG PILE (${pile.items.length})`;
    sfxDrop(pile.pos);
  }

  function pushToRomPad(kind, fromPos) {
    const idx = reclaim.romItems.length;
    const col = idx % 5;
    const row = Math.floor(idx / 5) % 4;
    const layer = Math.floor(idx / 20);
    const dest = new THREE.Vector3(
      reclaim.romPos.x - 1.8 + col * 0.9,
      0.55 + layer * 0.58,
      reclaim.romPos.z - 1.25 + row * 0.85
    );
    const mesh = createBitMesh(kind);
    const entry = { kind, mesh, ready: false };
    reclaim.romItems.push(entry);
    launchFlyItem(mesh, fromPos || dest, dest, 0.24, 1.3, () => {
      mesh.position.copy(dest);
      entry.ready = true;
    });
    if (reclaim.romLabel) reclaim.romLabel.tNode.textContent = `ROM SORT PAD (${reclaim.romItems.length})`;
  }

  function popFromClogPile(pile) {
    if (!pile || pile.items.length === 0) return null;
    const idx = pile.items.findIndex((e) => e.ready);
    const picked = pile.items.splice(idx >= 0 ? idx : pile.items.length - 1, 1)[0];
    if (picked && picked.mesh) scene.remove(picked.mesh);
    if (pile.items.length === 0) {
      if (pile.label && pile.label.el) pile.label.el.remove();
      const wIdx = worldLabels.indexOf(pile.label);
      if (wIdx >= 0) worldLabels.splice(wIdx, 1);
      reclaim.clogPiles.delete(gridKey(pile.col, pile.row));
    } else if (pile.label) {
      pile.label.tNode.textContent = `CLOG PILE (${pile.items.length})`;
    }
    return picked;
  }

  function isCellBackedUp(col, row, selfItem, elevated = false) {
    if (!elevated) {
      const pile = reclaim.clogPiles.get(gridKey(col, row));
      if (pile && pile.items.length >= CLOG_PILE_CAP) return true;
    }
    for (const other of reclaim.lineItems) {
      if (other === selfItem) continue;
      if (!!other.elevated !== !!elevated) continue;
      if (other.col === col && other.row === row && (other.stalled || other.progress < 0.42)) return true;
    }
    return false;
  }

  function triggerYardVehicleAction() {
    // 1. Wheel Loader: Power Dump (if near Hopper/ROM with cargo) OR Power Scoop (up to 4 nearby blocks at once!)
    const ld = reclaim.loader;
    if (ld && ld.piloted) {
      const bx = ld.pos.x + Math.sin(ld.rotY) * 2.3;
      const bz = ld.pos.z + Math.cos(ld.rotY) * 2.3;
      const bucketPt = { x: bx, z: bz };
      const nearHopper = dist2D(ld.pos, reclaim.funnelPos) < 5.6 || dist2D(bucketPt, reclaim.funnelPos) < 5.2;
      const nearRom = dist2D(ld.pos, reclaim.romPos) < 5.2 || dist2D(bucketPt, reclaim.romPos) < 4.8;
      if (ld.carry.length > 0 && (nearHopper || nearRom)) {
        let dumped = 0;
        while (ld.carry.length > 0 && dumped < 6) {
          const item = ld.carry.pop();
          if (item.mesh) scene.remove(item.mesh);
          if (nearHopper) {
            reclaim.funnelQueue.push(item.kind);
          } else {
            pushToRomPad(item.kind, new THREE.Vector3(bx, 1.4, bz));
            coopSend({ kind: 'rom_push', itemKind: item.kind });
          }
          dumped++;
        }
        ld.dumpAnim = 1.0;
        ld.dumpCooldown = 0.22;
        sfxDrop(nearHopper ? reclaim.funnelPos : reclaim.romPos);
        coopSend({ kind: 'veh_anim', veh: 'loader', anim: 'dump' });
        spawnFloatText(new THREE.Vector3(bx, 3.0, bz), `⬇️ DUMPED ${dumped} BLOCK${dumped > 1 ? 'S' : ''}!`, '#38bdf8');
        return;
      }
      // Power Scoop!
      ld.scoopAnim = 1.0;
      let scooped = 0;
      while (ld.carry.length < ld.cap && scooped < 4) {
        // Prefer closest spoil/yard block within 6.2 units of bucket
        let bestIdx = -1, bestD = 6.2;
        for (let si = 0; si < reclaim.spoilItems.length; si++) {
          const it = reclaim.spoilItems[si];
          const d = Math.hypot(it.pos.x - bx, it.pos.z - bz);
          if (d < bestD) { bestD = d; bestIdx = si; }
        }
        if (bestIdx >= 0) {
          const picked = reclaim.spoilItems.splice(bestIdx, 1)[0];
          if (picked.mesh) scene.remove(picked.mesh);
          wakeSpoilBlocksNear(picked.pos.x, picked.pos.z, picked.pos.y, 2.8);
          const cm = createBitMesh(picked.kind);
          scene.add(cm);
          ld.carry.push({ kind: picked.kind, mesh: cm });
          scooped++;
          continue;
        }
        // Fallback: scoop from any nearby Clog Pile within 5.2 units
        let gotClog = false;
        for (const pile of reclaim.clogPiles.values()) {
          if (pile.items.length > 0 && (dist2D(bucketPt, pile.pos) < 5.2 || dist2D(ld.pos, pile.pos) < 4.8)) {
            const popped = popFromClogPile(pile);
            if (popped) {
              const cm = createBitMesh(popped.kind);
              scene.add(cm);
              ld.carry.push({ kind: popped.kind, mesh: cm });
              scooped++;
              gotClog = true;
              break;
            }
          }
        }
        if (!gotClog) break;
      }
      if (scooped > 0) {
        ld.scoopCooldown = 0.2;
        if (reclaim.spoilLabel) reclaim.spoilLabel.tNode.textContent = `ZERO BIN & DUMP BUNKER (${reclaim.zerosBinned} binned · ${reclaim.spoilItems.length} unsorted)`;
        sfxPickup(ld.carry.length, ld.pos);
        coopSend({ kind: 'veh_anim', veh: 'loader', anim: 'scoop' });
        spawnFloatText(new THREE.Vector3(bx, 3.0, bz), `🚜 SCOOPED +${scooped} (${ld.carry.length}/${ld.cap})`, '#facc15');
      } else if (ld.carry.length >= ld.cap) {
        spawnFloatText(new THREE.Vector3(bx, 3.0, bz), 'BUCKET FULL! DRIVE TO HOPPER OR ROM PAD', '#fb923c');
      } else {
        sfxMuxClick();
        spawnFloatText(new THREE.Vector3(bx, 2.8, bz), 'DRIVE CLOSER TO ZERO BIN OR PILE TO SCOOP', '#94a3b8');
      }
      return;
    }

    // 2. Bulldozer: Hydraulic Blade Shove! Blasts & fans out blocks in front of the blade (higher numbers resist more!)
    const dz = reclaim.dozer;
    if (dz && dz.piloted) {
      if (dz.shoveCooldown > 0) return;
      dz.shoveCooldown = 0.42;
      dz.shoveAnim = 1.0;
      const fx = Math.sin(dz.rotY), fz = Math.cos(dz.rotY);
      const rx = Math.cos(dz.rotY), rz = -Math.sin(dz.rotY);
      let shoved = 0;
      for (let si = 0; si < reclaim.spoilItems.length; si++) {
        const b = reclaim.spoilItems[si];
        const dx = b.pos.x - dz.pos.x;
        const dzp = b.pos.z - dz.pos.z;
        const fwd = dx * fx + dzp * fz;
        const lat = dx * rx + dzp * rz;
        if (fwd > 0.2 && fwd < 6.4 && Math.abs(lat) < 3.4) {
          if (!b.mass) b.mass = blockPhysicsMass(b.kind);
          b.settled = false;
          b.sleepT = 0;
          b.ready = true;
          const ps = 1.0 / Math.pow(b.mass, 0.80);
          const latSign = lat >= 0 ? 1 : -1;
          const spread = (2.8 + Math.abs(lat) * 1.35) * ps * latSign;
          b.vel.x += (fx * 15.5 * ps) + rx * spread;
          b.vel.z += (fz * 15.5 * ps) + rz * spread;
          b.vel.y = Math.max(b.vel.y, (2.2 + Math.random() * 1.5) * ps);
          b.angVel.set((Math.random() - 0.5) * 6 * ps, latSign * 5 * ps, (Math.random() - 0.5) * 6 * ps);
          shoved++;
        }
      }
      // Also burst up to 5 blocks from any Clog Pile right in front of the blade
      const bladePt = { x: dz.pos.x + fx * 2.5, z: dz.pos.z + fz * 2.5 };
      for (const pile of reclaim.clogPiles.values()) {
        if (pile.items.length > 0 && dist2D(bladePt, pile.pos) < 4.5) {
          for (let k = 0; k < 5 && pile.items.length > 0; k++) {
            const popped = popFromClogPile(pile);
            if (!popped) break;
            const ps = 1.0 / Math.pow(blockPhysicsMass(popped.kind), 0.80);
            const side = (Math.random() - 0.5) * 6.0;
            spawnLooseYardBlock(
              popped.kind,
              new THREE.Vector3(pile.pos.x + fx * 0.9, 1.0, pile.pos.z + fz * 0.9),
              new THREE.Vector3((fx * 12.0 + rx * side) * ps, 2.8 * ps, (fz * 12.0 + rz * side) * ps)
            );
            shoved++;
          }
        }
      }
      sfxDrop(new THREE.Vector3(bladePt.x, 1.0, bladePt.z));
      coopSend({ kind: 'veh_anim', veh: 'dozer', anim: 'shove' });
      spawnFloatText(new THREE.Vector3(bladePt.x, 3.1, bladePt.z), shoved > 0 ? `🚧 SHOVED ${shoved} BLOCK${shoved > 1 ? 'S' : ''}!` : '🚧 BLADE SHOVE!', '#facc15');
    }
  }

  function updateReclaimYard(dt) {
    const bcx = bonusIsland.cx;

    // 1. Continuous Auto-Feed Supply Hopper at (10,2) with gradual speed ramp (1.0x -> 3.2x)!
    if (state.curIslandId === 9 || buildMode.active || reclaim.flowElapsed > 0) {
      reclaim.flowElapsed += dt;
    }
    const speedMult = 1.0 + Math.min(2.2, reclaim.flowElapsed * 0.009);
    reclaim.flowSpeedMult = speedMult;
    const feedInterval = Math.max(0.24, 1.15 / speedMult);
    const beltSpeed = 1.15 * Math.min(2.0, 0.85 + speedMult * 0.35);

    reclaim.feedTimer += dt;
    if (reclaim.feedTimer >= feedInterval && reclaim.lineItems.length < 84 && !isCellBackedUp(9, SPINE_ROW, null)) {
      reclaim.feedTimer = 0;
      const kind = reclaim.funnelQueue.length > 0
        ? reclaim.funnelQueue.shift()
        : CONTINUOUS_STREAM_POOL[reclaim.streamIdx++ % CONTINUOUS_STREAM_POOL.length];
      if (reclaim.funnelLabel) {
        reclaim.funnelLabel.tNode.textContent = reclaim.funnelQueue.length > 0
          ? `AUTO-FEED HOPPER (${speedMult.toFixed(1)}× · +${reclaim.funnelQueue.length} ret)`
          : `AUTO-FEED HOPPER (FLOW ${speedMult.toFixed(1)}×)`;
      }
      const mesh = createBitMesh(kind);
      const startPos = cellWorldPos(10, SPINE_ROW);
      mesh.position.set(startPos.x - 1.8, 0.88, startPos.z);
      scene.add(mesh);
      reclaim.lineItems.push({ kind, mesh, col: 9, row: SPINE_ROW, dir: 0, progress: 0, stalled: false, elevated: false });
    }

    // 1b. Auto-drain any Clog Pile sitting on top of a newly placed ground belt!
    if (reclaim.clogPiles.size > 0 && reclaim.lineItems.length < 84) {
      const drainInterval = Math.max(0.16, 0.30 / Math.min(2.0, speedMult));
      for (const [pKey, pile] of Array.from(reclaim.clogPiles.entries())) {
        const underTile = reclaim.gridTiles.get(pKey);
        if (!underTile) {
          if (pile.label && pile.label.sNode) pile.label.sNode.textContent = 'Spilled! Connect belt or scoop!';
          continue;
        }
        if (pile.label && pile.label.sNode) pile.label.sNode.textContent = 'Draining onto belt...';
        pile.drainTimer = (pile.drainTimer || 0) + dt;
        if (pile.drainTimer < drainInterval) continue;
        let occupied = false;
        for (const other of reclaim.lineItems) {
          if (!other.elevated && other.col === pile.col && other.row === pile.row && (other.stalled || other.progress < 0.62)) {
            occupied = true;
            break;
          }
        }
        if (occupied || reclaim.lineItems.length >= 84) continue;
        pile.drainTimer = 0;
        const popped = popFromClogPile(pile);
        if (popped) {
          const mesh = createBitMesh(popped.kind);
          mesh.position.set(pile.pos.x, 0.88, pile.pos.z);
          scene.add(mesh);
          reclaim.lineItems.push({
            kind: popped.kind,
            mesh,
            col: pile.col,
            row: pile.row,
            dir: underTile.dir,
            progress: 0.48,
            stalled: false,
            elevated: false,
          });
        }
      }
    }

    // 2. Move blocks across the 11x6 2D Conveyor Grid with REAL physical clogging & piles (NO magical teleporting!)
    for (let i = reclaim.lineItems.length - 1; i >= 0; i--) {
      const it = reclaim.lineItems[i];
      const cellK = gridKey(it.col, it.row);
      const upperT = reclaim.upperTiles.get(cellK);
      const groundT = reclaim.gridTiles.get(cellK);
      const curTile = it.elevated
        ? (upperT || (groundT && (groundT.type === 'ramp_down' || groundT.type === 'uturn') ? groundT : null))
        : groundT;
      const curBay = it.elevated ? null : bayAtCell(it.col, it.row);

      // Arrived directly at a Sorting Ring cell via conveyor (continuous flow — never stalls on a matching ring!)
      if (curBay) {
        const fromP = it.mesh.position.clone();
        const isScrap = it.kind === 'and0' || it.kind === 'xor0';
        if (!isScrap && BIT_DEF[it.kind].num === curBay.num) {
          scene.remove(it.mesh);
          reclaim.lineItems.splice(i, 1);
          depositIntoReclaimBay(curBay, it.kind, fromP);
        } else {
          // Wrong ring -> physically spills into a Clog Pile right beside the belt!
          const dPrev = DIRS[it.dir] || DIRS[0];
          const prevC = it.col - dPrev.dx;
          const prevR = it.row - dPrev.dz;
          const pile = reclaim.clogPiles.get(gridKey(prevC, prevR));
          if (pile && pile.items.length >= CLOG_PILE_CAP) {
            it.stalled = true;
          } else {
            scene.remove(it.mesh);
            reclaim.lineItems.splice(i, 1);
            addBlockToClogPile(prevC, prevR, it.kind, fromP);
          }
        }
        continue;
      }

      // Physically rode a belt into the Zero Bin cell (0, 2) -> zeros binned, non-zeros returned via Grab-Arm Crane!
      if (it.col === 0 && it.row === SPINE_ROW) {
        const fromP = it.mesh.position.clone();
        scene.remove(it.mesh);
        reclaim.lineItems.splice(i, 1);
        sendBlockToSpoilPit(it.kind, fromP);
        continue;
      }

      // Hit an empty cell with NO belt (dead end!) -> spills into a physical 3D Clog Pile right here!
      if (!curTile) {
        const fromP = it.mesh.position.clone();
        const pile = reclaim.clogPiles.get(gridKey(it.col, it.row));
        if (pile && pile.items.length >= CLOG_PILE_CAP) {
          it.stalled = true;
        } else {
          scene.remove(it.mesh);
          reclaim.lineItems.splice(i, 1);
          addBlockToClogPile(it.col, it.row, it.kind, fromP);
        }
        continue;
      }

      // Determine exact outgoing direction & elevation for this tile
      let nextDirIdx = curTile.dir;
      let nextElevated = !!it.elevated;
      let divertToSideTray = false;
      if (curTile.type === 'bridge') {
        // Elevated blocks ride the upper bridge deck in its arrow direction; ground blocks pass straight underneath!
        nextDirIdx = it.elevated ? curTile.dir : it.dir;
      } else if (curTile.type === 'bridge_l') {
        nextDirIdx = it.elevated ? (curTile.dir + 1) % 4 : it.dir;
      } else if (curTile.type === 'bridge_r') {
        nextDirIdx = it.elevated ? (curTile.dir + 3) % 4 : it.dir;
      } else if (curTile.type === 'ramp_up') {
        nextDirIdx = curTile.dir;
        nextElevated = true;
      } else if (curTile.type === 'ramp_down') {
        nextDirIdx = curTile.dir;
        nextElevated = false;
      } else if (curTile.type === 'uturn') {
        nextDirIdx = (curTile.dir + 2) % 4;
        nextElevated = !it.elevated;
      } else if (curTile.type === 'corner' || curTile.type === 'corner_l') {
        nextDirIdx = (curTile.dir + 1) % 4;
        nextElevated = false;
      } else if (curTile.type === 'corner_r') {
        nextDirIdx = (curTile.dir + 3) % 4;
        nextElevated = false;
      } else if (curTile.type === 'cross') {
        // '+' multisection: cross straight through if continuing belt/bay exists ahead, otherwise merge onto tile's arrow direction!
        nextElevated = false;
        const inD = DIRS[it.dir] || DIRS[0];
        const sc = it.col + inD.dx, sr = it.row + inD.dz;
        const straightOk = reclaim.gridTiles.has(gridKey(sc, sr)) || !!bayAtCell(sc, sr) || (sc === 0 && sr === SPINE_ROW);
        nextDirIdx = straightOk ? it.dir : curTile.dir;
      } else if (isDiverterType(curTile.type)) {
        nextElevated = false;
        const matched = evaluateGateRule(curTile.rule, it.kind);
        if (matched) {
          const bDirIdx = divertBranchDir(curTile);
          const bDir = DIRS[bDirIdx];
          const bc = it.col + bDir.dx, br = it.row + bDir.dz;
          const hasBranchTarget = reclaim.gridTiles.has(gridKey(bc, br)) || !!bayAtCell(bc, br) || (bc === 0 && br === SPINE_ROW);
          if (hasBranchTarget) {
            nextDirIdx = bDirIdx;
          } else {
            divertToSideTray = true;
          }
        }
      } else {
        nextElevated = false;
      }

      const nd = DIRS[nextDirIdx];
      const nextC = it.col + nd.dx;
      const nextR = it.row + nd.dz;

      // Back-pressure check: if the cell ahead is backed up/clogged, pause near exit of this belt!
      if (!divertToSideTray && it.progress >= 0.72 && isCellBackedUp(nextC, nextR, it, nextElevated)) {
        it.stalled = true;
      } else {
        it.stalled = false;
        it.progress += dt * beltSpeed;
      }

      const center = cellWorldPos(it.col, it.row);
      const curD = DIRS[it.dir] || DIRS[0];
      const prevCell = cellWorldPos(it.col - curD.dx, it.row - curD.dz);
      const nextCell = cellWorldPos(it.col + nd.dx, it.row + nd.dz);
      const p = Math.min(1, it.progress);

      // Smooth vertical elevation interpolation (ground 0.88 <-> high-clearance bridge 2.75)
      const yStart = (curTile.type === 'ramp_down') ? 2.75 : (curTile.type === 'ramp_up') ? 0.88 : (it.elevated ? 2.75 : 0.88);
      const yEnd   = (curTile.type === 'ramp_up')   ? 2.75 : (curTile.type === 'ramp_down') ? 0.88 : (nextElevated ? 2.75 : 0.88);
      const yLift  = yStart + (yEnd - yStart) * p;

      if (p < 0.5) {
        const k = p * 2;
        it.mesh.position.set(prevCell.x + (center.x - prevCell.x) * (0.5 + k * 0.5), yLift, prevCell.z + (center.z - prevCell.z) * (0.5 + k * 0.5));
      } else {
        const k = (p - 0.5) * 2;
        it.mesh.position.set(center.x + (nextCell.x - center.x) * (k * 0.5), yLift, center.z + (nextCell.z - center.z) * (k * 0.5));
      }

      if (it.progress >= 1.0) {
        if (divertToSideTray) {
          const bDir = DIRS[divertBranchDir(curTile)];
          if (curTile.divertItems.length < 8) {
            const fromP = it.mesh.position.clone();
            const trayPos = new THREE.Vector3(curTile.pos.x + bDir.dx * 3.1, 0, curTile.pos.z + bDir.dz * 3.1);
            scene.remove(it.mesh);
            reclaim.lineItems.splice(i, 1);
            pushOutputTray(curTile.divertItems, it.kind, fromP, trayPos, 1.3);
            sfxMuxClick(curTile.pos);
          } else {
            // Side tray full -> overflows into a HUGE physical Clog Pile right beside the T-Diverter!
            const bc = it.col + bDir.dx, br = it.row + bDir.dz;
            const pile = reclaim.clogPiles.get(gridKey(bc, br));
            if (pile && pile.items.length >= CLOG_PILE_CAP) {
              it.progress = 0.95;
              it.stalled = true;
            } else {
              const fromP = it.mesh.position.clone();
              scene.remove(it.mesh);
              reclaim.lineItems.splice(i, 1);
              addBlockToClogPile(bc, br, it.kind, fromP);
            }
          }
          continue;
        }
        if (isDiverterType(curTile.type) && nextDirIdx !== curTile.dir) sfxMuxClick(curTile.pos);
        // Check if stepping off-grid -> spill into Clog Pile on current cell
        if (nextC < 0 || nextC >= GRID_COLS || nextR < 0 || nextR >= GRID_ROWS) {
          const pile = reclaim.clogPiles.get(gridKey(it.col, it.row));
          if (pile && pile.items.length >= CLOG_PILE_CAP) {
            it.progress = 0.95;
            it.stalled = true;
          } else {
            const fromP = it.mesh.position.clone();
            scene.remove(it.mesh);
            reclaim.lineItems.splice(i, 1);
            addBlockToClogPile(it.col, it.row, it.kind, fromP);
          }
          continue;
        }
        it.progress = 0;
        it.col = nextC;
        it.row = nextR;
        it.dir = nextDirIdx;
        it.elevated = nextElevated;
      }
    }

    // 2b. Real 3D rigid-body pile physics inside the Dump Bunker
    updateSpoilPitPhysics(dt);

    // 2c. Driveable Yard Wheel Loader: drive onto Zero Bin / yard blocks / Clogs to auto-scoop, OR press [SPACE] / HUD button for Power Scoop / Dump!
    if (reclaim.loader) {
      const ld = reclaim.loader;
      ld.scoopCooldown = Math.max(0, ld.scoopCooldown - dt);
      ld.dumpCooldown = Math.max(0, ld.dumpCooldown - dt);
      ld.scoopAnim = Math.max(0, ld.scoopAnim - dt * 3.4);
      ld.dumpAnim = Math.max(0, ld.dumpAnim - dt * 3.4);
      if (ld.piloted) {
        ld.pos.set(player.pos.x, 0, player.pos.z);
        ld.rotY = player.char.root.rotation.y;
        const bx = ld.pos.x + Math.sin(ld.rotY) * 2.3;
        const bz = ld.pos.z + Math.cos(ld.rotY) * 2.3;
        const bucketPt = { x: bx, z: bz };

        // Auto-scoop any Zero Bin or spread-out yard block near the front bucket!
        if (ld.scoopCooldown <= 0 && ld.carry.length < ld.cap && reclaim.spoilItems.length > 0) {
          let bestIdx = -1, bestD = 3.8;
          for (let si = 0; si < reclaim.spoilItems.length; si++) {
            const it = reclaim.spoilItems[si];
            if (!it.ready) continue;
            const d = Math.hypot(it.pos.x - bx, it.pos.z - bz);
            if (d < bestD) { bestD = d; bestIdx = si; }
          }
          if (bestIdx >= 0) {
            const picked = reclaim.spoilItems.splice(bestIdx, 1)[0];
            if (picked.mesh) scene.remove(picked.mesh);
            wakeSpoilBlocksNear(picked.pos.x, picked.pos.z, picked.pos.y, 2.2);
            const cm = createBitMesh(picked.kind);
            scene.add(cm);
            ld.carry.push({ kind: picked.kind, mesh: cm });
            ld.scoopCooldown = 0.13;
            ld.scoopAnim = 0.85;
            if (reclaim.spoilLabel) reclaim.spoilLabel.tNode.textContent = `ZERO BIN & DUMP BUNKER (${reclaim.zerosBinned} binned · ${reclaim.spoilItems.length} unsorted)`;
            sfxPickup(ld.carry.length, ld.pos);
          }
        }
        // Also auto-scoop from any Clog Pile you drive into!
        if (ld.scoopCooldown <= 0 && ld.carry.length < ld.cap && reclaim.clogPiles.size > 0) {
          for (const pile of reclaim.clogPiles.values()) {
            if (pile.items.length > 0 && (dist2D(bucketPt, pile.pos) < 3.6 || dist2D(ld.pos, pile.pos) < 3.4)) {
              const popped = popFromClogPile(pile);
              if (popped) {
                const cm = createBitMesh(popped.kind);
                scene.add(cm);
                ld.carry.push({ kind: popped.kind, mesh: cm });
                ld.scoopCooldown = 0.13;
                ld.scoopAnim = 0.85;
                sfxPickup(ld.carry.length, ld.pos);
                break;
              }
            }
          }
        }
        // Auto-dump into Auto-Feed Hopper!
        const nearHopper = dist2D(ld.pos, reclaim.funnelPos) < 5.0 || dist2D(bucketPt, reclaim.funnelPos) < 4.5;
        const nearRom = dist2D(ld.pos, reclaim.romPos) < 4.6 || dist2D(bucketPt, reclaim.romPos) < 4.2;
        if (ld.dumpCooldown <= 0 && ld.carry.length > 0 && nearHopper) {
          const item = ld.carry.pop();
          if (item.mesh) scene.remove(item.mesh);
          reclaim.funnelQueue.push(item.kind);
          ld.dumpCooldown = 0.11;
          ld.dumpAnim = 0.85;
          sfxDrop(reclaim.funnelPos);
        }
        // Auto-dump onto ROM Sort Pad (so Robots, Forklifts & Drones sort them!)
        if (ld.dumpCooldown <= 0 && ld.carry.length > 0 && nearRom) {
          const item = ld.carry.pop();
          if (item.mesh) scene.remove(item.mesh);
          pushToRomPad(item.kind, new THREE.Vector3(bx, 1.4, bz));
          ld.dumpCooldown = 0.11;
          ld.dumpAnim = 0.85;
          sfxDrop(reclaim.romPos);
          coopSend({ kind: 'rom_push', itemKind: item.kind });
        }
        const ab = document.getElementById('btn-vehicle-action');
        if (ab && ab.classList.contains('active')) {
          ab.textContent = (ld.carry.length > 0 && (nearHopper || nearRom))
            ? `⬇️ DUMP BUCKET (${ld.carry.length}/${ld.cap}) [SPACE]`
            : `🚜 SCOOP BUCKET (${ld.carry.length}/${ld.cap}) [SPACE]`;
        }
      }
      ld.root.position.copy(ld.pos);
      ld.root.rotation.y = ld.rotY;
      // Animate hydraulic bucket arms (dips down to scoop, lifts up when carrying, tilts forward on dump)
      if (ld.bucketPivot) {
        const carryLift = ld.carry.length > 0 ? -0.18 : 0.04;
        const scoopDip = ld.scoopAnim * 0.36;
        const dumpTilt = ld.dumpAnim * 0.45;
        ld.bucketPivot.rotation.x = carryLift + scoopDip + dumpTilt;
      }
      const liftY = 1.15 + (ld.carry.length > 0 ? 0.25 : 0) - ld.scoopAnim * 0.28;
      ld.carry.forEach((it, idx) => {
        const fx = Math.sin(ld.rotY) * 2.3;
        const fz = Math.cos(ld.rotY) * 2.3;
        const sx = Math.cos(ld.rotY) * ((idx % 3 - 1) * 0.52);
        const sz = -Math.sin(ld.rotY) * ((idx % 3 - 1) * 0.52);
        it.mesh.position.set(ld.pos.x + fx + sx, liftY + Math.floor(idx / 3) * 0.54, ld.pos.z + fz + sz);
        it.mesh.rotation.y = ld.rotY;
      });
      if (ld.label) {
        ld.label.pos.set(ld.pos.x, 3.6, ld.pos.z);
        ld.label.tNode.textContent = ld.remotePilotName
          ? `🚜 LOADER · ${ld.remotePilotName}`
          : `🚜 WHEEL LOADER (${ld.carry.length}/${ld.cap})`;
        ld.label.sNode.textContent = ld.piloted
          ? '[SPACE] Scoop/Dump · Drive into Zero Bin, Hopper or ROM · [E] Exit'
          : (ld.remotePilotName ? 'Driven by Co-Op teammate' : 'Walk up to drive! Scoop Zero Bin -> Hopper or ROM');
      }
    }

    // 2d. Driveable Yard Bulldozer: plows, pushes & spreads heavy/light blocks out of the Zero Bin across the yard!
    if (reclaim.dozer) {
      const dz = reclaim.dozer;
      dz.shoveCooldown = Math.max(0, dz.shoveCooldown - dt);
      dz.shoveAnim = Math.max(0, dz.shoveAnim - dt * 4.0);
      let pushedMass = 0;
      if (dz.piloted) {
        const prevX = dz.pos.x, prevZ = dz.pos.z;
        dz.pos.set(player.pos.x, 0, player.pos.z);
        dz.rotY = player.char.root.rotation.y;
        const moveDist = Math.hypot(dz.pos.x - prevX, dz.pos.z - prevZ);
        const fx = Math.sin(dz.rotY), fz = Math.cos(dz.rotY);
        const rx = Math.cos(dz.rotY), rz = -Math.sin(dz.rotY);
        const speedMag = dt > 0.001 ? Math.min(18, moveDist / dt) : 0;

        // Continuously plow & fan out any spoil/yard blocks in front of the 4.2-wide steel blade!
        if (speedMag > 0.35 || dz.shoveAnim > 0.1) {
          const baseForce = Math.max(speedMag * 1.45, dz.shoveAnim * 16.0);
          for (let si = 0; si < reclaim.spoilItems.length; si++) {
            const b = reclaim.spoilItems[si];
            const dx = b.pos.x - dz.pos.x;
            const dzp = b.pos.z - dz.pos.z;
            const fwd = dx * fx + dzp * fz;
            const lat = dx * rx + dzp * rz;
            if (fwd > 0.4 && fwd < 3.45 && Math.abs(lat) < 2.45) {
              if (!b.mass) b.mass = blockPhysicsMass(b.kind);
              b.settled = false;
              b.sleepT = 0;
              b.ready = true;
              pushedMass += b.mass;
              // Higher number blocks have higher mass and resist pushing!
              const pushScale = 1.0 / Math.pow(b.mass, 0.85);
              const fwdImpulse = baseForce * pushScale;
              const latSign = lat >= 0 ? 1 : -1;
              const spreadImpulse = (1.6 + Math.abs(lat) * 0.9) * pushScale * latSign;
              b.vel.x += (fx * fwdImpulse + rx * spreadImpulse) * Math.min(1, dt * 10.0);
              b.vel.z += (fz * fwdImpulse + rz * spreadImpulse) * Math.min(1, dt * 10.0);
              b.vel.y = Math.max(b.vel.y, (0.8 + Math.random() * 1.1) * pushScale);
              b.angVel.y += latSign * 2.5 * pushScale;
              // Physically clear the blade face so blocks never clip inside the dozer
              if (fwd < 2.55) {
                const pushOut = (2.55 - fwd) * Math.min(1, 0.45 + 0.55 * pushScale);
                b.pos.x += fx * pushOut;
                b.pos.z += fz * pushOut;
              }
            }
          }
          // Also burst Clog Piles the Bulldozer drives through into spreadable physical yard blocks!
          if (reclaim.clogPiles.size > 0) {
            const bladePt = { x: dz.pos.x + fx * 2.25, z: dz.pos.z + fz * 2.25 };
            for (const pile of reclaim.clogPiles.values()) {
              if (pile.items.length > 0 && dist2D(bladePt, pile.pos) < 2.8) {
                const popped = popFromClogPile(pile);
                if (popped) {
                  const m = blockPhysicsMass(popped.kind);
                  const ps = 1.0 / Math.pow(m, 0.85);
                  const side = (Math.random() - 0.5) * 4.5;
                  spawnLooseYardBlock(
                    popped.kind,
                    new THREE.Vector3(pile.pos.x + fx * 0.8, 0.85, pile.pos.z + fz * 0.8),
                    new THREE.Vector3((fx * 8.5 + rx * side) * ps, 2.0 * ps, (fz * 8.5 + rz * side) * ps)
                  );
                }
              }
            }
          }
        }
        // Engine bog-down feedback when plowing heavy 255 / 1024 lumps!
        const targetResist = Math.min(1.0, pushedMass / 28.0);
        dz.loadResist += (targetResist - dz.loadResist) * Math.min(1, dt * 7.5);
      } else {
        dz.loadResist = 0;
      }
      dz.root.position.copy(dz.pos);
      dz.root.rotation.y = dz.rotY;
      if (dz.bladeGroup) {
        dz.bladeGroup.position.z = dz.shoveAnim * 0.72;
        dz.bladeGroup.position.y = -dz.shoveAnim * 0.12;
      }
      if (dz.label) {
        dz.label.pos.set(dz.pos.x, 3.6, dz.pos.z);
        dz.label.tNode.textContent = dz.remotePilotName
          ? `🚧 DOZER · ${dz.remotePilotName}`
          : (dz.piloted && dz.loadResist > 0.35 ? '🚧 BULLDOZER (HEAVY LOAD!)' : '🚧 BULLDOZER');
        dz.label.sNode.textContent = dz.piloted
          ? '[SPACE] Blade Shove · Push & spread blocks out of Zero Bin · [E] Exit'
          : (dz.remotePilotName ? 'Driven by Co-Op teammate' : 'Walk up to drive! Push & spread blocks out of Zero Bin');
      }
    }

    // 3. Full-Span Functional Overhead Grab-Arm Gantry Crane (Dump Bunker -> Auto-Feed Hopper!)
    const gc = reclaim.grabCrane;
    if (gc && gc.trolley) {
      const spoilRelX = reclaim.spoilBounds.cx - bcx;
      const pileRelX = reclaim.pilePos.x - bcx;
      if (gc.phase === 'idle') {
        if (reclaim.spoilItems.some((e) => e.ready)) gc.phase = 'toSpoil';
      } else if (gc.phase === 'toSpoil') {
        gc.tx += Math.sign(spoilRelX - gc.tx) * Math.min(Math.abs(spoilRelX - gc.tx), dt * 16.0);
        if (Math.abs(gc.tx - spoilRelX) < 0.2) gc.phase = 'lowerGrab';
      } else if (gc.phase === 'lowerGrab') {
        gc.clawY -= dt * 8.5;
        gc.jawL.rotation.z = 0.45; gc.jawR.rotation.z = -0.45;
        if (gc.clawY <= -7.6) {
          // Pick the highest ready block on top of the physics pile & wake nearby blocks so the pile slumps!
          let bestIdx = -1, bestY = -1;
          for (let si = 0; si < reclaim.spoilItems.length; si++) {
            const se = reclaim.spoilItems[si];
            if (se.ready && se.pos.y > bestY) { bestY = se.pos.y; bestIdx = si; }
          }
          if (bestIdx >= 0) {
            const picked = reclaim.spoilItems.splice(bestIdx, 1)[0];
            scene.remove(picked.mesh);
            wakeSpoilBlocksNear(picked.pos.x, picked.pos.z, picked.pos.y);
            const carryMesh = createBitMesh(picked.kind);
            carryMesh.position.set(0, -0.85, 0);
            gc.clawHead.add(carryMesh);
            gc.carried = { kind: picked.kind, mesh: carryMesh };
            if (reclaim.spoilLabel) reclaim.spoilLabel.tNode.textContent = `ZERO BIN & DUMP BUNKER (${reclaim.zerosBinned} binned · ${reclaim.spoilItems.length} unsorted)`;
            sfxPickup(2, reclaim.spoilPos);
          }
          gc.jawL.rotation.z = 0.1; gc.jawR.rotation.z = -0.1;
          gc.phase = 'hoist';
        }
      } else if (gc.phase === 'hoist') {
        gc.clawY += dt * 8.5;
        if (gc.clawY >= -1.8) {
          gc.clawY = -1.8;
          gc.phase = gc.carried ? 'toPile' : 'idle';
        }
      } else if (gc.phase === 'toPile') {
        gc.tx += Math.sign(pileRelX - gc.tx) * Math.min(Math.abs(pileRelX - gc.tx), dt * 15.0);
        if (Math.abs(gc.tx - pileRelX) < 0.25) gc.phase = 'release';
      } else if (gc.phase === 'release') {
        gc.jawL.rotation.z = 0.48; gc.jawR.rotation.z = -0.48;
        if (gc.carried) {
          const retKind = gc.carried.kind;
          const worldDrop = new THREE.Vector3(reclaim.funnelPos.x, 7.6, reclaim.funnelPos.z);
          const flyMesh = createBitMesh(retKind);
          gc.clawHead.remove(gc.carried.mesh);
          gc.carried = null;
          launchFlyItem(flyMesh, worldDrop, new THREE.Vector3(reclaim.funnelPos.x, 2.5, reclaim.funnelPos.z), 0.30, 1.0, () => {
            scene.remove(flyMesh);
            reclaim.funnelQueue.push(retKind);
          });
          sfxDrop(reclaim.funnelPos);
        }
        gc.phase = 'idle';
      }
      gc.trolley.position.x = gc.tx;
      gc.clawHead.position.y = gc.clawY;
      const cLen = Math.max(0.6, Math.abs(gc.clawY));
      gc.cable.scale.y = cLen / 1.8;
      gc.cable.position.y = -cLen / 2;
    }

    // 4-6. Multiplexed Round-Robin + Shortest-Path Dispatcher with Job Leases & Anti-Stacking Separation
    const nowMs = performance.now();
    const lerpAng = (cur, target, alpha) => {
      let diff = ((target - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      return cur + diff * Math.min(1, alpha);
    };

    // Build live catalog of all available pickup sources & item counts
    const jobCatalog = new Map();
    for (const [k, tile] of reclaim.gridTiles.entries()) {
      if (!isDiverterType(tile.type) || !tile.divertItems || tile.divertItems.length === 0) continue;
      let validCount = 0;
      for (const e of tile.divertItems) {
        if (e.ready && findReclaimBayForKind(e.kind) !== null) validCount++;
      }
      if (validCount > 0) {
        const bDir = DIRS[divertBranchDir(tile)];
        jobCatalog.set(`tray:${k}`, {
          key: `tray:${k}`, src: 'tray', tile, pile: null,
          pos: { x: tile.pos.x + bDir.dx * 3.1, z: tile.pos.z + bDir.dz * 3.1 },
          available: validCount, scrapCount: 0,
        });
      }
    }
    for (const [k, pile] of reclaim.clogPiles.entries()) {
      let validCount = 0, scrapCount = 0;
      for (const e of pile.items) {
        if (!e.ready) continue;
        if (findReclaimBayForKind(e.kind) !== null) validCount++;
        else if (e.kind === 'and0' || e.kind === 'xor0') scrapCount++;
      }
      if (validCount > 0 || scrapCount > 0) {
        jobCatalog.set(`clog:${k}`, {
          key: `clog:${k}`, src: 'clog', tile: null, pile,
          pos: pile.pos, available: validCount, scrapCount,
        });
      }
    }

    if (reclaim.romItems.length > 0) {
      let validCount = 0, scrapCount = 0;
      for (const e of reclaim.romItems) {
        if (!e.ready) continue;
        if (findReclaimBayForKind(e.kind) !== null) validCount++;
        else if (e.kind === 'and0' || e.kind === 'xor0' || e.kind === '0') scrapCount++;
      }
      if (validCount > 0 || scrapCount > 0) {
        jobCatalog.set('rom:0', {
          key: 'rom:0', src: 'rom', tile: null, pile: null,
          pos: reclaim.romPos, available: validCount, scrapCount,
        });
      }
    }

    // Track reserved capacity per source across all currently leased jobs
    const reservedCap = new Map();
    const reserveSource = (key, cap) => reservedCap.set(key, (reservedCap.get(key) || 0) + cap);

    // Validate existing job leases (release stale, emptied, or timed-out leases)
    const allAgents = [
      ...reclaim.minions.map((a, i) => ({ kind: 'minion', agent: a, idx: i, cap: 1 })),
      ...reclaim.forklifts.map((a, i) => ({ kind: 'forklift', agent: a, idx: i, cap: 3 })),
      ...reclaim.drones.map((a, i) => ({ kind: 'drone', agent: a, idx: i, cap: 2 })),
    ];
    for (const entry of allAgents) {
      const a = entry.agent;
      const carrying = entry.kind === 'minion' ? !!a.carry : a.carry.length > 0;
      if (carrying) { a.job = null; continue; }
      if (a.job) {
        const live = jobCatalog.get(a.job.key);
        const stillValid = live && (
          live.available > 0 || (entry.kind === 'minion' && live.scrapCount > 0)
        ) && (nowMs - a.job.assignedAt < 10000);
        if (stillValid) {
          a.job.pos = live.pos;
          a.job.tile = live.tile;
          a.job.pile = live.pile;
          reserveSource(a.job.key, entry.cap);
        } else {
          a.job = null;
        }
      }
    }

    // Round-robin dispatch across idle agents using shortest-path + load-balanced reservation scoring!
    if (allAgents.length > 0 && jobCatalog.size > 0) {
      const nA = allAgents.length;
      const startIdx = reclaim.rrCursor % nA;
      reclaim.rrCursor = (reclaim.rrCursor + 1) % nA;
      for (let step = 0; step < nA; step++) {
        const entry = allAgents[(startIdx + step) % nA];
        const a = entry.agent;
        const carrying = entry.kind === 'minion' ? !!a.carry : a.carry.length > 0;
        if (carrying || a.job) continue;

        let bestJob = null, bestScore = Infinity;
        for (const job of jobCatalog.values()) {
          const supply = job.available + (entry.kind === 'minion' ? job.scrapCount : 0);
          if (supply <= 0) continue;
          const res = reservedCap.get(job.key) || 0;
          // Never dogpile a source that already has enough agents leased to clear it!
          if (res >= supply) continue;
          const dist = dist2D(a.pos, job.pos);
          const roleBias = (entry.kind === 'minion' && job.src === 'tray') ? -3.0
            : (entry.kind !== 'minion' && job.src === 'clog') ? -3.5 : 0;
          const loadPenalty = res * 6.5;
          const score = dist + roleBias + loadPenalty;
          if (score < bestScore) {
            bestScore = score;
            bestJob = job;
          }
        }
        if (bestJob) {
          a.job = {
            key: bestJob.key, src: bestJob.src, pos: bestJob.pos,
            tile: bestJob.tile, pile: bestJob.pile, assignedAt: nowMs,
          };
          reserveSource(bestJob.key, entry.cap);
        }
      }
    }

    // Smooth peer-separation helper so agents never stack inside each other
    const applySeparation = (list, self, minDist, strength) => {
      let sx = 0, sz = 0;
      for (const other of list) {
        if (other === self) continue;
        const dx = self.pos.x - other.pos.x;
        const dz = self.pos.z - other.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-5 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const push = ((minDist - d) / minDist) * strength;
          sx += (dx / d) * push;
          sz += (dz / d) * push;
        } else if (dSq <= 1e-5) {
          sx += (Math.random() - 0.5) * strength;
          sz += (Math.random() - 0.5) * strength;
        }
      }
      self.pos.x += sx * dt;
      self.pos.z += sz * dt;
    };

    // 4. Working Robots (assigned via dispatcher; stage neatly along South perimeter when idle)
    reclaim.minions.forEach((mn, idx) => {
      if (!mn.carry) {
        const job = mn.job;
        const targetPos = job
          ? job.pos
          : { x: bonusIsland.cx - 14 + (idx % 6) * 4.6, z: bonusIsland.cz + 24.5 + Math.floor(idx / 6) * 2.4 };
        const d = dist2D(mn.pos, targetPos);
        const stopR = job ? 1.65 : 0.8;
        if (d > stopR) {
          const ang = Math.atan2(targetPos.x - mn.pos.x, targetPos.z - mn.pos.z);
          mn.pos.x += Math.sin(ang) * 7.8 * dt;
          mn.pos.z += Math.cos(ang) * 7.8 * dt;
          mn.rotY = lerpAng(mn.rotY, ang, dt * 10);
          mn.walkCycle += dt * 13;
        } else if (job) {
          let pickedKind = null;
          if (job.src === 'tray' && job.tile && job.tile.divertItems) {
            const pIdx = job.tile.divertItems.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (pIdx >= 0) {
              const e = job.tile.divertItems.splice(pIdx, 1)[0];
              if (e && e.mesh) scene.remove(e.mesh);
              pickedKind = e ? e.kind : null;
            }
          } else if (job.src === 'rom' && reclaim.romItems.length > 0) {
            let pIdx = reclaim.romItems.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (pIdx < 0) pIdx = reclaim.romItems.findIndex((e) => e.ready && (e.kind === 'and0' || e.kind === 'xor0' || e.kind === '0'));
            if (pIdx >= 0) {
              const e = reclaim.romItems.splice(pIdx, 1)[0];
              if (e && e.mesh) scene.remove(e.mesh);
              pickedKind = e ? e.kind : null;
              if (reclaim.romLabel) reclaim.romLabel.tNode.textContent = `ROM SORT PAD (${reclaim.romItems.length})`;
            }
          } else if (job.src === 'clog' && job.pile && job.pile.items) {
            let pIdx = job.pile.items.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (pIdx < 0) pIdx = job.pile.items.findIndex((e) => e.ready && (e.kind === 'and0' || e.kind === 'xor0'));
            if (pIdx >= 0) {
              const e = job.pile.items.splice(pIdx, 1)[0];
              if (e && e.mesh) scene.remove(e.mesh);
              pickedKind = e ? e.kind : null;
              if (job.pile.items.length === 0) {
                if (job.pile.label && job.pile.label.el) job.pile.label.el.remove();
                const wIdx = worldLabels.indexOf(job.pile.label);
                if (wIdx >= 0) worldLabels.splice(wIdx, 1);
                reclaim.clogPiles.delete(gridKey(job.pile.col, job.pile.row));
              } else if (job.pile.label) {
                job.pile.label.tNode.textContent = `CLOG PILE (${job.pile.items.length})`;
              }
            }
          }
          mn.job = null;
          if (pickedKind) {
            mn.carry = pickedKind;
            mn.targetBay = findReclaimBayForKind(pickedKind);
            mn.toSpoil = !mn.targetBay;
            mn.carryMesh = createBitMesh(pickedKind);
            scene.add(mn.carryMesh);
            sfxPickup(1, mn.pos);
          }
        }
      } else {
        if (!mn.targetBay) mn.targetBay = findReclaimBayForKind(mn.carry);
        const destPos = mn.targetBay ? mn.targetBay.pos : reclaim.spoilPos;
        const d = dist2D(mn.pos, destPos);
        if (d > 1.85) {
          const ang = Math.atan2(destPos.x - mn.pos.x, destPos.z - mn.pos.z);
          mn.pos.x += Math.sin(ang) * 7.8 * dt;
          mn.pos.z += Math.cos(ang) * 7.8 * dt;
          mn.rotY = lerpAng(mn.rotY, ang, dt * 10);
          mn.walkCycle += dt * 13;
        } else {
          if (mn.carryMesh) { scene.remove(mn.carryMesh); mn.carryMesh = null; }
          const dropFrom = new THREE.Vector3(mn.pos.x, 1.7, mn.pos.z);
          if (mn.targetBay) depositIntoReclaimBay(mn.targetBay, mn.carry, dropFrom);
          else sendBlockToSpoilPit(mn.carry, dropFrom);
          mn.carry = null; mn.targetBay = null; mn.toSpoil = false; mn.job = null;
        }
      }
      applySeparation(reclaim.minions, mn, 1.8, 5.5);
      mn.char.root.position.copy(mn.pos);
      mn.char.root.rotation.y = mn.rotY;
      if (mn.carryMesh) {
        mn.carryMesh.position.set(mn.pos.x + Math.sin(mn.rotY) * 0.65, 1.55, mn.pos.z + Math.cos(mn.rotY) * 0.65);
        mn.carryMesh.rotation.y = mn.rotY;
      }
    });

    // 5. Yard Forklifts (heavy 3-block haulers assigned via dispatcher; park neatly along North-East edge when idle)
    reclaim.forklifts.forEach((fk, idx) => {
      if (fk.carry.length === 0) {
        const job = fk.job;
        const targetPos = job
          ? job.pos
          : { x: bonusIsland.cx + 12 - (idx % 4) * 5.2, z: bonusIsland.cz - 24.5 - Math.floor(idx / 4) * 3.0 };
        const d = dist2D(fk.pos, targetPos);
        const stopR = job ? 2.3 : 1.0;
        if (d > stopR) {
          const ang = Math.atan2(targetPos.x - fk.pos.x, targetPos.z - fk.pos.z);
          fk.pos.x += Math.sin(ang) * 11.4 * dt;
          fk.pos.z += Math.cos(ang) * 11.4 * dt;
          fk.rotY = lerpAng(fk.rotY, ang, dt * 8);
        } else if (job) {
          if (job.src === 'rom' && reclaim.romItems.length > 0) {
            const firstIdx = reclaim.romItems.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (firstIdx >= 0) {
              const bay = findReclaimBayForKind(reclaim.romItems[firstIdx].kind);
              const wantNum = bay.num;
              for (let g = 0; g < 3; g++) {
                const pIdx = reclaim.romItems.findIndex((e) => e.ready && BIT_DEF[e.kind].num === wantNum && e.kind !== 'and0' && e.kind !== 'xor0');
                if (pIdx < 0) break;
                const e = reclaim.romItems.splice(pIdx, 1)[0];
                if (e && e.mesh) scene.remove(e.mesh);
                const cm = createBitMesh(e.kind);
                scene.add(cm);
                fk.carry.push({ kind: e.kind, mesh: cm });
              }
              if (reclaim.romLabel) reclaim.romLabel.tNode.textContent = `ROM SORT PAD (${reclaim.romItems.length})`;
              fk.targetBay = bay; fk.toFunnel = false;
              sfxPickup(fk.carry.length, fk.pos);
            }
          } else if (job.src === 'clog' && job.pile && job.pile.items) {
            const firstIdx = job.pile.items.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (firstIdx >= 0) {
              const bay = findReclaimBayForKind(job.pile.items[firstIdx].kind);
              const wantNum = bay.num;
              for (let g = 0; g < 3; g++) {
                const pIdx = job.pile.items.findIndex((e) => e.ready && BIT_DEF[e.kind].num === wantNum && e.kind !== 'and0' && e.kind !== 'xor0');
                if (pIdx < 0) break;
                const e = job.pile.items.splice(pIdx, 1)[0];
                if (e && e.mesh) scene.remove(e.mesh);
                const cm = createBitMesh(e.kind);
                scene.add(cm);
                fk.carry.push({ kind: e.kind, mesh: cm });
              }
              if (job.pile.items.length === 0) {
                if (job.pile.label && job.pile.label.el) job.pile.label.el.remove();
                const wIdx = worldLabels.indexOf(job.pile.label);
                if (wIdx >= 0) worldLabels.splice(wIdx, 1);
                reclaim.clogPiles.delete(gridKey(job.pile.col, job.pile.row));
              } else if (job.pile.label) {
                job.pile.label.tNode.textContent = `CLOG PILE (${job.pile.items.length})`;
              }
              fk.targetBay = bay; fk.toFunnel = false;
              sfxPickup(fk.carry.length, fk.pos);
            }
          } else if (job.src === 'tray' && job.tile && job.tile.divertItems) {
            const firstIdx = job.tile.divertItems.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (firstIdx >= 0) {
              const bay = findReclaimBayForKind(job.tile.divertItems[firstIdx].kind);
              const wantNum = bay.num;
              for (let g = 0; g < 3; g++) {
                const pIdx = job.tile.divertItems.findIndex((e) => e.ready && BIT_DEF[e.kind].num === wantNum && e.kind !== 'and0' && e.kind !== 'xor0');
                if (pIdx < 0) break;
                const e = job.tile.divertItems.splice(pIdx, 1)[0];
                if (e && e.mesh) scene.remove(e.mesh);
                const cm = createBitMesh(e.kind);
                scene.add(cm);
                fk.carry.push({ kind: e.kind, mesh: cm });
              }
              fk.targetBay = bay; fk.toFunnel = false;
              sfxPickup(fk.carry.length, fk.pos);
            }
          }
          fk.job = null;
        }
      } else {
        const destPos = fk.toFunnel ? reclaim.funnelPos : (fk.targetBay ? fk.targetBay.pos : reclaim.spoilPos);
        const d = dist2D(fk.pos, destPos);
        if (d > 2.4) {
          const ang = Math.atan2(destPos.x - fk.pos.x, destPos.z - fk.pos.z);
          fk.pos.x += Math.sin(ang) * 11.4 * dt;
          fk.pos.z += Math.cos(ang) * 11.4 * dt;
          fk.rotY = lerpAng(fk.rotY, ang, dt * 8);
        } else {
          const dropFrom = new THREE.Vector3(fk.pos.x, 1.8, fk.pos.z);
          while (fk.carry.length > 0) {
            const it = fk.carry.pop();
            scene.remove(it.mesh);
            if (fk.toFunnel) reclaim.funnelQueue.push(it.kind);
            else if (fk.targetBay) depositIntoReclaimBay(fk.targetBay, it.kind, dropFrom);
            else sendBlockToSpoilPit(it.kind, dropFrom);
          }
          fk.targetBay = null; fk.toFunnel = false; fk.job = null;
          sfxDrop(destPos);
          checkReclaimPass();
        }
      }
      applySeparation(reclaim.forklifts, fk, 2.9, 7.0);
      fk.model.root.position.copy(fk.pos);
      fk.model.root.rotation.y = fk.rotY;
      fk.carry.forEach((it, cIdx) => {
        it.mesh.position.set(fk.pos.x + Math.sin(fk.rotY) * 1.15, 0.9 + cIdx * 0.58, fk.pos.z + Math.cos(fk.rotY) * 1.15);
        it.mesh.rotation.y = fk.rotY;
      });
    });

    // 6. Yard Sorting Drones (layered altitudes + dispatcher + air-traffic separation so they never stack!)
    reclaim.drones.forEach((dr, idx) => {
      if (dr.model.rotors) dr.model.rotors.forEach((r) => { r.rotation.y += dt * 26; });
      const hoverAlt = 4.35 + (idx % 3) * 0.65;
      if (dr.carry.length === 0) {
        const job = dr.job;
        const orbitAng = nowMs * 0.0005 + idx * ((Math.PI * 2) / Math.max(1, reclaim.drones.length));
        const targetPos = job
          ? job.pos
          : { x: bonusIsland.cx + Math.cos(orbitAng) * 19.5, z: bonusIsland.cz + Math.sin(orbitAng) * 18.5 };
        const d = dist2D(dr.pos, targetPos);
        const stopR = job ? 1.85 : 1.0;
        if (d > stopR) {
          const ang = Math.atan2(targetPos.x - dr.pos.x, targetPos.z - dr.pos.z);
          const spd = job ? 15.2 : 7.5;
          dr.pos.x += Math.sin(ang) * spd * dt;
          dr.pos.z += Math.cos(ang) * spd * dt;
          dr.rotY = lerpAng(dr.rotY, ang, dt * 9);
        } else if (job) {
          if (job.src === 'rom' && reclaim.romItems.length > 0) {
            const firstIdx = reclaim.romItems.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (firstIdx >= 0) {
              const bay = findReclaimBayForKind(reclaim.romItems[firstIdx].kind);
              const wantNum = bay.num;
              for (let g = 0; g < 2; g++) {
                const pIdx = reclaim.romItems.findIndex((e) => e.ready && BIT_DEF[e.kind].num === wantNum && e.kind !== 'and0' && e.kind !== 'xor0');
                if (pIdx < 0) break;
                const e = reclaim.romItems.splice(pIdx, 1)[0];
                if (e && e.mesh) scene.remove(e.mesh);
                const cm = createBitMesh(e.kind);
                scene.add(cm);
                dr.carry.push({ kind: e.kind, mesh: cm });
              }
              if (reclaim.romLabel) reclaim.romLabel.tNode.textContent = `ROM SORT PAD (${reclaim.romItems.length})`;
              dr.targetBay = bay; dr.toFunnel = false;
              sfxPickup(dr.carry.length, dr.pos);
            }
          } else if (job.src === 'clog' && job.pile && job.pile.items) {
            const firstIdx = job.pile.items.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (firstIdx >= 0) {
              const bay = findReclaimBayForKind(job.pile.items[firstIdx].kind);
              const wantNum = bay.num;
              for (let g = 0; g < 2; g++) {
                const pIdx = job.pile.items.findIndex((e) => e.ready && BIT_DEF[e.kind].num === wantNum && e.kind !== 'and0' && e.kind !== 'xor0');
                if (pIdx < 0) break;
                const e = job.pile.items.splice(pIdx, 1)[0];
                if (e && e.mesh) scene.remove(e.mesh);
                const cm = createBitMesh(e.kind);
                scene.add(cm);
                dr.carry.push({ kind: e.kind, mesh: cm });
              }
              if (job.pile.items.length === 0) {
                if (job.pile.label && job.pile.label.el) job.pile.label.el.remove();
                const wIdx = worldLabels.indexOf(job.pile.label);
                if (wIdx >= 0) worldLabels.splice(wIdx, 1);
                reclaim.clogPiles.delete(gridKey(job.pile.col, job.pile.row));
              } else if (job.pile.label) {
                job.pile.label.tNode.textContent = `CLOG PILE (${job.pile.items.length})`;
              }
              dr.targetBay = bay; dr.toFunnel = false;
              sfxPickup(dr.carry.length, dr.pos);
            }
          } else if (job.src === 'tray' && job.tile && job.tile.divertItems) {
            const firstIdx = job.tile.divertItems.findIndex((e) => e.ready && findReclaimBayForKind(e.kind) !== null);
            if (firstIdx >= 0) {
              const bay = findReclaimBayForKind(job.tile.divertItems[firstIdx].kind);
              const wantNum = bay.num;
              for (let g = 0; g < 2; g++) {
                const pIdx = job.tile.divertItems.findIndex((e) => e.ready && BIT_DEF[e.kind].num === wantNum && e.kind !== 'and0' && e.kind !== 'xor0');
                if (pIdx < 0) break;
                const e = job.tile.divertItems.splice(pIdx, 1)[0];
                if (e && e.mesh) scene.remove(e.mesh);
                const cm = createBitMesh(e.kind);
                scene.add(cm);
                dr.carry.push({ kind: e.kind, mesh: cm });
              }
              dr.targetBay = bay; dr.toFunnel = false;
              sfxPickup(dr.carry.length, dr.pos);
            }
          }
          dr.job = null;
        }
      } else {
        const destPos = dr.toFunnel ? reclaim.funnelPos : (dr.targetBay ? dr.targetBay.pos : reclaim.spoilPos);
        const d = dist2D(dr.pos, destPos);
        if (d > 1.9) {
          const ang = Math.atan2(destPos.x - dr.pos.x, destPos.z - dr.pos.z);
          dr.pos.x += Math.sin(ang) * 15.2 * dt;
          dr.pos.z += Math.cos(ang) * 15.2 * dt;
          dr.rotY = lerpAng(dr.rotY, ang, dt * 9);
        } else {
          const dropFrom = new THREE.Vector3(dr.pos.x, hoverAlt - 0.5, dr.pos.z);
          while (dr.carry.length > 0) {
            const it = dr.carry.pop();
            scene.remove(it.mesh);
            if (dr.toFunnel) reclaim.funnelQueue.push(it.kind);
            else if (dr.targetBay) depositIntoReclaimBay(dr.targetBay, it.kind, dropFrom);
            else sendBlockToSpoilPit(it.kind, dropFrom);
          }
          dr.targetBay = null; dr.toFunnel = false; dr.job = null;
          sfxDrop(destPos);
          checkReclaimPass();
        }
      }
      applySeparation(reclaim.drones, dr, 2.7, 9.0);
      dr.model.root.position.set(dr.pos.x, hoverAlt + Math.sin(nowMs * 0.006 + idx * 1.3) * 0.22, dr.pos.z);
      dr.model.root.rotation.y = dr.rotY;
      dr.carry.forEach((it, cIdx) => {
        it.mesh.position.set(dr.pos.x, hoverAlt - 0.9 - cIdx * 0.55, dr.pos.z);
        it.mesh.rotation.y = dr.rotY;
      });
    });
  }

  /* =========================================================================
     BPN1 BINARY STATE SAVE / LOAD (BURNOUT Protocol Net v1 — gameId=16, op=0x16)
     Wire format matches server/bits_crush_srv/bpn_proto.go & web/bpn_proto.js
     ========================================================================= */
  const BPN1_STORAGE_KEY = 'burnout_bit_factory_bpn_v1';
  const YARD_MAP_STORAGE_KEY = 'burnout_bit_factory_yard_v1';
  const COOP_ROOM_SAVE_PREFIX = 'burnout_bf_coop_room_';
  let yardMapLoaded = false;
  let coopRoomHydrated = false;
  let coopSaveTimer = 0;

  function getActiveCoopRoomCode() {
    return ((coop && coop.room && coop.room.code) || (coop && coop.lastRoomCode) || (coop && coop.pendingRoomCode) || '').trim().toUpperCase();
  }

  function saveCoopRoomState(immediate = false) {
    // Co-Op persistence now lives on the Go server (MySQL factory_rooms), not browser localStorage.
    if (coop && coop.isCoopSession) return;
    if (!coop || !coop.isCoopSession || !coopRoomHydrated) return;
    const code = getActiveCoopRoomCode();
    if (!code) return;
    const doSave = () => {
      coopSaveTimer = 0;
      try {
        const snap = buildCoopSnapshot();
        snap.savedAt = Date.now();
        snap.curIslandId = state.curIslandId;
        snap.maxUnlockedIsland = state.maxUnlockedIsland;
        snap.laydownComplete = !!state.laydownComplete;
        snap.gameCompleted = !!state.gameCompleted;
        snap.bonusComplete = !!state.bonusComplete;
        localStorage.setItem(COOP_ROOM_SAVE_PREFIX + code, JSON.stringify(snap));
      } catch (_) { /* ignore storage quota errors */ }
    };
    if (immediate) {
      if (coopSaveTimer) { clearTimeout(coopSaveTimer); coopSaveTimer = 0; }
      doSave();
      return;
    }
    if (!coopSaveTimer) {
      coopSaveTimer = setTimeout(doSave, 350);
    }
  }

  function loadCoopRoomState(code) {
    const clean = (code || '').trim().toUpperCase();
    if (!clean) { coopRoomHydrated = true; return false; }
    try {
      const raw = localStorage.getItem(COOP_ROOM_SAVE_PREFIX + clean);
      if (!raw) { coopRoomHydrated = true; return false; }
      const snap = JSON.parse(raw);
      if (!snap || typeof snap !== 'object') { coopRoomHydrated = true; return false; }
      applyCoopSnapshot(snap, true);
      if (typeof snap.curIslandId === 'number') state.curIslandId = Math.min(ISLANDS.length - 1, Math.max(0, snap.curIslandId));
      if (typeof snap.maxUnlockedIsland === 'number') state.maxUnlockedIsland = Math.min(ISLANDS.length - 1, Math.max(0, snap.maxUnlockedIsland));
      if (snap.laydownComplete) state.laydownComplete = true;
      if (snap.gameCompleted) state.gameCompleted = true;
      if (snap.bonusComplete) state.bonusComplete = true;
      coopRoomHydrated = true;
      return true;
    } catch (_) {
      coopRoomHydrated = true;
      return false;
    }
  }

  function saveSortingYardMap() {
    if (coop && coop.isCoopSession) { saveCoopRoomState(); return; }
    if (!yardMapLoaded) return;
    try {
      const ground = [];
      for (const t of reclaim.gridTiles.values()) {
        const rec = { c: t.col, r: t.row, t: t.type, d: t.dir };
        if (t.rule) rec.rule = { op: t.rule.op, param: t.rule.param };
        ground.push(rec);
      }
      const upper = [];
      for (const t of reclaim.upperTiles.values()) {
        upper.push({ c: t.col, r: t.row, t: t.type, d: t.dir });
      }
      const payload = {
        v: 2,
        cols: GRID_COLS,
        rows: GRID_ROWS,
        spineRow: SPINE_ROW,
        ground,
        upper,
        minions: reclaim.minions.length,
        forklifts: reclaim.forklifts.length,
        drones: reclaim.drones.length,
        zerosBinned: reclaim.zerosBinned,
      };
      localStorage.setItem(YARD_MAP_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) { /* ignore storage quota errors */ }
  }

  function loadSortingYardMap() {
    try {
      const raw = localStorage.getItem(YARD_MAP_STORAGE_KEY);
      if (!raw) { yardMapLoaded = true; return false; }
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.ground)) { yardMapLoaded = true; return false; }

      // Clear starter tiles before restoring saved layout
      Array.from(reclaim.upperTiles.keys()).forEach((k) => {
        const [c, r] = k.split(',').map(Number);
        removeGridTile(c, r, 'upper');
      });
      Array.from(reclaim.gridTiles.keys()).forEach((k) => {
        const [c, r] = k.split(',').map(Number);
        removeGridTile(c, r, 'ground');
      });

      const rowOffset = (typeof data.spineRow === 'number') ? (SPINE_ROW - data.spineRow) : 0;
      for (const rec of data.ground) {
        const c = Number(rec.c);
        const r = Number(rec.r) + rowOffset;
        if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS || isFixedGridCell(c, r)) continue;
        placeGridTile(c, r, rec.t, Number(rec.d) || 0, rec.rule || null, false);
      }
      if (Array.isArray(data.upper)) {
        for (const rec of data.upper) {
          const c = Number(rec.c);
          const r = Number(rec.r) + rowOffset;
          if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS || isFixedGridCell(c, r)) continue;
          placeGridTile(c, r, rec.t, Number(rec.d) || 0, null, false);
        }
      }

      // Restore hired workers (silently, no double-charging)
      const wantMinions = Math.min(MAX_YARD_MINIONS, Math.max(0, Number(data.minions) || 0));
      while (reclaim.minions.length < wantMinions) hireReclaimMinion(true);
      while (reclaim.minions.length > wantMinions) removeReclaimMinion(true);
      const wantForklifts = Math.min(MAX_YARD_FORKLIFTS, Math.max(0, Number(data.forklifts) || 0));
      while (reclaim.forklifts.length < wantForklifts) hireReclaimForklift(true);
      while (reclaim.forklifts.length > wantForklifts) removeReclaimForklift(true);
      const wantDrones = Math.min(MAX_YARD_DRONES, Math.max(0, Number(data.drones) || 0));
      while (reclaim.drones.length < wantDrones) hireReclaimDrone(true);
      while (reclaim.drones.length > wantDrones) removeReclaimDrone(true);

      if (typeof data.zerosBinned === 'number' && data.zerosBinned > 0) {
        reclaim.zerosBinned = data.zerosBinned;
        if (reclaim.spoilLabel) {
          reclaim.spoilLabel.tNode.textContent = `ZERO BIN & DUMP BUNKER (${reclaim.zerosBinned} binned · ${reclaim.spoilItems.length} unsorted)`;
        }
      }
      checkReclaimPass();
      yardMapLoaded = true;
      return true;
    } catch (_) {
      yardMapLoaded = true;
      return false;
    }
  }
  const BPN1_GAME_BIT_FACTORY = 16;
  const BPN1_OP_FACTORY_STATE = 0x16;
  const BPN1_FLAG_TAGGED = 0x01;
  const BIT_KIND_LIST = Object.keys(BIT_DEF);
  const bpnSessionId = (Math.random() * 0xffffffff) >>> 0;
  let bpnSeq = 0;
  let autoSaveTimer = 0;

  const bpnCrcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function bpnCrc32(bytes, len = bytes.length) {
    let crc = 0xffffffff;
    for (let i = 0; i < len; i++) crc = bpnCrcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function encodeBPN1FactoryState() {
    const donePadIndices = [];
    unlockPads.forEach((p, idx) => { if (p.done) donePadIndices.push(idx); });
    const discIndices = [];
    LOGIC_RULES.forEach((r, idx) => { if (state.discovered.has(r.id)) discIndices.push(idx); });
    const logSlice = state.shippingLog.slice(-512);

    // Payload layout (little-endian):
    // [0] schemaVer=1, [1] flagsBitmask, [2] curIslandId, [3] maxUnlockedIsland
    // [4..11] cash (f64), [12..19] totalEarned (f64), [20..23] overclockBonus (f32)
    // [24..25] capacity (u16), [26] upgradeLv, [27] spawnerLv, [28] stsLoaded, [29] reclaimFlags
    // [30..33] scrapShipped (u32), [34] islandCount
    // islandCount * 3 bytes: [unlocked|mastered<<1, contractIdx, contractProg]
    // 11 bytes laydownBays counts + 11 bytes reclaimBays counts
    // [u16 donePadCount] + donePadCount * u16
    // [u16 discCount] + discCount * u8
    // [u16 logLen] + logLen * u8 (index into BIT_KIND_LIST)
    const nIsl = ISLANDS.length;
    const payloadLen = 35 + nIsl * 3 + 22 + 2 + donePadIndices.length * 2 + 2 + discIndices.length + 2 + logSlice.length;
    const frame = new Uint8Array(16 + payloadLen + 8);
    const dv = new DataView(frame.buffer);

    // 16-byte BPN1 header
    frame[0] = 0x42; // 'B'
    frame[1] = 0x50; // 'P'
    frame[2] = 1;    // version
    frame[3] = BPN1_GAME_BIT_FACTORY;
    frame[4] = BPN1_OP_FACTORY_STATE;
    frame[5] = BPN1_FLAG_TAGGED;
    frame[6] = 0;    // slotId
    frame[7] = 0;    // reserved
    dv.setUint32(8, bpnSessionId, true);
    dv.setUint32(12, (++bpnSeq) >>> 0, true);

    let o = 16;
    frame[o++] = 1;
    frame[o++] = (state.laydownComplete ? 1 : 0) | (state.gameCompleted ? 2 : 0) | (state.bonusComplete ? 4 : 0);
    frame[o++] = state.curIslandId & 0xff;
    frame[o++] = state.maxUnlockedIsland & 0xff;
    dv.setFloat64(o, state.cash, true); o += 8;
    dv.setFloat64(o, state.totalEarned, true); o += 8;
    dv.setFloat32(o, state.overclockBonus, true); o += 4;
    dv.setUint16(o, state.capacity, true); o += 2;
    frame[o++] = state.upgradeLv & 0xff;
    frame[o++] = state.spawnerLv & 0xff;
    frame[o++] = (stsCrane ? stsCrane.loadedCount : 0) & 0xff;
    frame[o++] = (reclaim.controllerUnlocked ? 1 : 0) | (reclaim.craneUnlocked ? 2 : 0) | (reclaim.forkliftUnlocked ? 4 : 0) | (reclaim.labourerUnlocked ? 8 : 0);
    dv.setUint32(o, state.scrapShipped >>> 0, true); o += 4;
    frame[o++] = nIsl;
    for (let i = 0; i < nIsl; i++) {
      const isl = ISLANDS[i];
      frame[o++] = (isl.unlocked ? 1 : 0) | (isl.mastered ? 2 : 0);
      frame[o++] = isl.contractIdx & 0xff;
      frame[o++] = isl.contractProg & 0xff;
    }
    for (let i = 0; i < 11; i++) frame[o++] = (laydownBays[i] ? laydownBays[i].items.length : 0) & 0xff;
    for (let i = 0; i < 11; i++) frame[o++] = (reclaimBays[i] ? reclaimBays[i].items.length : 0) & 0xff;
    dv.setUint16(o, donePadIndices.length, true); o += 2;
    for (const pi of donePadIndices) { dv.setUint16(o, pi, true); o += 2; }
    dv.setUint16(o, discIndices.length, true); o += 2;
    for (const di of discIndices) frame[o++] = di & 0xff;
    dv.setUint16(o, logSlice.length, true); o += 2;
    for (const k of logSlice) {
      const ki = BIT_KIND_LIST.indexOf(k);
      frame[o++] = ki >= 0 ? ki : 0;
    }

    // 8-byte BPN1 CRC32 trailer
    const crc = bpnCrc32(frame, o);
    dv.setUint32(o, crc, true);
    dv.setUint32(o + 4, 0, true);
    return frame;
  }

  let skipSaveOnUnload = false;
  function saveGameStateBPN1() {
    if (skipSaveOnUnload) return;
    if (coop && coop.isCoopSession) { saveCoopRoomState(); return; }
    try {
      const bytes = encodeBPN1FactoryState();
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      localStorage.setItem(BPN1_STORAGE_KEY, btoa(bin));
    } catch (_) { /* ignore storage quota errors */ }
    saveSortingYardMap();
  }

  function loadGameStateBPN1() {
    window._hydratingFactorySnap = true;
    try { return _loadGameStateBPN1Inner(); } finally { window._hydratingFactorySnap = false; }
  }
  function _loadGameStateBPN1Inner() {
    try {
      const b64 = localStorage.getItem(BPN1_STORAGE_KEY);
      if (!b64) return false;
      const bin = atob(b64);
      if (bin.length < 24) return false;
      const frame = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) frame[i] = bin.charCodeAt(i);
      if (frame[0] !== 0x42 || frame[1] !== 0x50 || frame[2] !== 1) return false;
      if (frame[3] !== BPN1_GAME_BIT_FACTORY || frame[4] !== BPN1_OP_FACTORY_STATE) return false;
      const dv = new DataView(frame.buffer);
      const bodyEnd = frame.length - 8;
      if ((frame[5] & BPN1_FLAG_TAGGED) !== 0) {
        const expectedCrc = dv.getUint32(bodyEnd, true);
        if (bpnCrc32(frame, bodyEnd) !== expectedCrc) return false;
      }

      let o = 16;
      const schemaVer = frame[o++];
      if (schemaVer !== 1) return false;
      const flags = frame[o++];
      state.laydownComplete = !!(flags & 1);
      state.gameCompleted = !!(flags & 2);
      state.bonusComplete = !!(flags & 4);
      state.curIslandId = Math.min(ISLANDS.length - 1, frame[o++]);
      if (ISLANDS[state.curIslandId] && ISLANDS[state.curIslandId].disabled) state.curIslandId = 7;
      state.maxUnlockedIsland = Math.min(ISLANDS.length - 1, frame[o++]);
      if (ISLANDS[state.maxUnlockedIsland] && ISLANDS[state.maxUnlockedIsland].disabled) state.maxUnlockedIsland = 7;
      state.cash = dv.getFloat64(o, true); o += 8;
      state.totalEarned = dv.getFloat64(o, true); o += 8;
      state.overclockBonus = dv.getFloat32(o, true); o += 4;
      state.capacity = Math.max(6, dv.getUint16(o, true)); o += 2;
      state.upgradeLv = Math.max(1, frame[o++]);
      state.spawnerLv = Math.max(1, frame[o++]);
      const stsLoaded = frame[o++];
      const reclaimFlags = frame[o++];
      state.scrapShipped = dv.getUint32(o, true); o += 4;

      const nIsl = frame[o++];
      for (let i = 0; i < nIsl; i++) {
        const f = frame[o++];
        const ci = frame[o++];
        const cp = frame[o++];
        if (i < ISLANDS.length) {
          ISLANDS[i].unlocked = !!(f & 1);
          ISLANDS[i].mastered = !!(f & 2);
          ISLANDS[i].contractIdx = ci;
          ISLANDS[i].contractProg = cp;
          if (ISLANDS[i].disabled) {
            ISLANDS[i].unlocked = false;
            ISLANDS[i].mastered = false;
          } else if (ISLANDS[i].unlocked && i > 0) {
            const isl = ISLANDS[i];
            if (isl.group) isl.group.visible = true;
            addWalkRect(isl.cx - isl.w / 2 + 0.7, isl.cx + isl.w / 2 - 0.7, isl.cz - isl.d / 2 + 0.7, isl.cz + isl.d / 2 - 0.7);
          }
        }
      }

      const layCounts = [];
      for (let i = 0; i < 11; i++) layCounts.push(frame[o++]);
      const recCounts = [];
      for (let i = 0; i < 11; i++) recCounts.push(frame[o++]);

      const donePadCount = dv.getUint16(o, true); o += 2;
      for (let i = 0; i < donePadCount; i++) {
        const pi = dv.getUint16(o, true); o += 2;
        const pad = unlockPads[pi];
        if (pad && !pad.done) {
          pad.paid = pad.cost;
          pad.done = true;
          setPadVisibility(pad, false);
          try { pad.onUnlock(); } catch (_) {}
        }
      }

      const discCount = dv.getUint16(o, true); o += 2;
      for (let i = 0; i < discCount; i++) {
        const di = frame[o++];
        if (LOGIC_RULES[di]) state.discovered.add(LOGIC_RULES[di].id);
      }

      const logLen = dv.getUint16(o, true); o += 2;
      state.shippingLog.length = 0;
      for (let i = 0; i < logLen; i++) {
        const ki = frame[o++];
        if (BIT_KIND_LIST[ki]) state.shippingLog.push(BIT_KIND_LIST[ki]);
      }

      // Restore STS loaded count & Laydown / Reclaim bays visually
      if (stsCrane && stsLoaded > 0) {
        stsCrane.loadedCount = stsLoaded;
        if (stsLabel) {
          stsLabel.tNode.textContent = `STS SEA-CONTAINER CRANE (${stsLoaded} / 32)`;
          stsLabel.sNode.textContent = stsLoaded >= 32 ? 'SHIP FULLY LOADED! (32/32) ★' : `${32 - stsLoaded} Giant Containers Left`;
        }
      }
      layCounts.forEach((cnt, idx) => {
        const bay = laydownBays[idx];
        if (!bay) return;
        for (let k = 0; k < Math.min(cnt, bay.qty); k++) {
          const m = createBitMesh(bay.kind);
          const sc = BIT_DEF[bay.kind].scale || 1.0;
          m.position.set(bay.pos.x + (k === 0 ? -0.45 : 0.45), 0.24 * sc + 0.12, bay.pos.z);
          scene.add(m);
          bay.items.push({ kind: bay.kind, mesh: m });
        }
        if (bay.label) bay.label.sNode.textContent = `${bay.items.length}/${bay.qty}${bay.items.length >= bay.qty ? ' ✓' : ''}`;
      });
      recCounts.forEach((cnt, idx) => {
        const bay = reclaimBays[idx];
        if (!bay) return;
        for (let k = 0; k < Math.min(cnt, bay.qty); k++) {
          const m = createBitMesh(bay.kind);
          const sc = Math.min(1.4, BIT_DEF[bay.kind].scale || 1.0);
          m.position.copy(baySlotPosition(bay, k, sc));
          scene.add(m);
          bay.items.push({ kind: bay.kind, mesh: m });
        }
        if (bay.label) bay.label.sNode.textContent = `${bay.items.length}/${bay.qty}${bay.items.length >= bay.qty ? ' ✓' : ''}`;
      });

      if (state.gameCompleted && trophyPillEl) trophyPillEl.hidden = false;
      if (reclaimFlags & 1) reclaim.controllerUnlocked = true;
      if (reclaimFlags & 2) { reclaim.craneUnlocked = true; if (reclaim.craneGroup) reclaim.craneGroup.visible = true; }

      const isl = ISLANDS[state.curIslandId];
      player.pos.set(isl.cx, isl.y || 0, isl.cz + 3);
      player.char.root.position.copy(player.pos);
      return true;
    } catch (_) {
      return false;
    }
  }

  window.addEventListener('beforeunload', saveGameStateBPN1);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGameStateBPN1(); });

  function debugBonusLevel(opts = {}) {
    const res = debugLevelUp(10, opts);
    triggerGameCompleted();
    return res;
  }

  function solveSortingYard() {
    const ground = [
      // Central Spine (Row 4, East -> West): filters 1024 -> 1; only 0 reaches the Zero Bin at (0, 4)
      { c: 9, r: 4, t: 'tdivert_r', d: 0, rule: { op: 'shr_bit', param: 10 } },
      { c: 8, r: 4, t: 'tdivert_r', d: 0, rule: { op: 'and_all', param: 255 } },
      { c: 7, r: 4, t: 'tdivert',   d: 0, rule: { op: 'and_any', param: 160 } },
      { c: 6, r: 4, t: 'tdivert_r', d: 0, rule: { op: 'shr_bit', param: 6 } },
      { c: 5, r: 4, t: 'tdivert',   d: 0, rule: { op: 'shr_bit', param: 3 } },
      { c: 4, r: 4, t: 'tdivert_r', d: 0, rule: { op: 'shr_bit', param: 4 } },
      { c: 3, r: 4, t: 'tdivert',   d: 0, rule: { op: 'shr_bit', param: 1 } },
      { c: 2, r: 4, t: 'tdivert_r', d: 0, rule: { op: 'shr_bit', param: 2 } },
      { c: 1, r: 4, t: 'tdivert',   d: 0, rule: { op: 'shr_bit', param: 0 } },
      // North branches -> Row 1 Rings (1024, 255, 64, 16, 4)
      { c: 9, r: 3, t: 'straight', d: 3 }, { c: 9, r: 2, t: 'straight', d: 3 },
      { c: 8, r: 3, t: 'straight', d: 3 }, { c: 8, r: 2, t: 'corner', d: 3 }, { c: 7, r: 2, t: 'corner_r', d: 0 },
      { c: 6, r: 3, t: 'straight', d: 3 }, { c: 6, r: 2, t: 'corner', d: 3 }, { c: 5, r: 2, t: 'corner_r', d: 0 },
      { c: 4, r: 3, t: 'straight', d: 3 }, { c: 4, r: 2, t: 'corner', d: 3 }, { c: 3, r: 2, t: 'corner_r', d: 0 },
      { c: 2, r: 3, t: 'straight', d: 3 }, { c: 2, r: 2, t: 'corner', d: 3 }, { c: 1, r: 2, t: 'corner_r', d: 0 },
      // South branches -> Row 7 Rings (128, 32, 8, 2, 1)
      { c: 7, r: 5, t: 'tdivert', d: 1, rule: { op: 'shr_bit', param: 7 } },
      { c: 8, r: 5, t: 'straight', d: 2 }, { c: 9, r: 5, t: 'corner_r', d: 2 }, { c: 9, r: 6, t: 'straight', d: 1 },
      { c: 7, r: 6, t: 'straight', d: 1 },
      { c: 5, r: 5, t: 'straight', d: 1 }, { c: 5, r: 6, t: 'straight', d: 1 },
      { c: 3, r: 5, t: 'straight', d: 1 }, { c: 3, r: 6, t: 'straight', d: 1 },
      { c: 1, r: 5, t: 'straight', d: 1 }, { c: 1, r: 6, t: 'straight', d: 1 },
    ];
    Array.from(reclaim.upperTiles.keys()).forEach((k) => { const [c, r] = k.split(',').map(Number); removeGridTile(c, r, 'upper'); });
    Array.from(reclaim.gridTiles.keys()).forEach((k) => { const [c, r] = k.split(',').map(Number); removeGridTile(c, r, 'ground'); });
    for (const rec of ground) {
      placeGridTile(rec.c, rec.r, rec.t, rec.d, rec.rule || null, false);
    }
    applyWorkerCounts(MAX_YARD_MINIONS, MAX_YARD_FORKLIFTS, MAX_YARD_DRONES);
    saveSortingYardMap();
    if (coop.room || coop.isCoopSession) {
      coopSend({ kind: 'yard_clear' });
      coopSend(buildCoopSnapshot());
      coopBroadcastWorkers();
    }
    renderBuilderUI();
    updateBuildGhost();
    sfxUnlock();
    return 'Built complete 10-ring Bitwise Sorting Yard (zero crossings, zero leaks)!';
  }

  window.bitFactoryDebug = {
    solveSortingYard,
    maxLevel: debugMaxLevel,
    bonusLevel: debugBonusLevel,
    levelUp: debugLevelUp,
    teleport: debugTeleportToIsland,
    giveCash: debugGiveCash,
    saveNow: () => { saveGameStateBPN1(); return 'Saved BPN1 binary state to localStorage'; },
    clearSave: () => { localStorage.removeItem(BPN1_STORAGE_KEY); localStorage.removeItem(YARD_MAP_STORAGE_KEY); return 'Cleared BPN1 & Sorting Yard map save (reload to start fresh)'; },
    boardMech: () => { if (mech.unlocked) { boardMech(); return 'Boarded MK-IV Mech'; } return 'Unlock LVL 8 Mech first (or run maxLevel())'; },
    boardTitan: () => { if (titan.unlocked) { boardTitan(); return 'Boarded Super Mega Titan'; } return 'Unlock LVL 9 Titan first (or run maxLevel())'; },
    boardStacker: () => { if (stacker.unlocked) { boardStacker(); return 'Boarded Container Reach-Stacker'; } return 'Unlock LVL 9 Stacker first (or run maxLevel())'; },
    state,
    ISLANDS,
  };
  window.maxLevel = debugMaxLevel;
  window.bonusLevel = debugBonusLevel;
  window.levelUp = debugLevelUp;
  window.giveCash = debugGiveCash;
  window.teleport = debugTeleportToIsland;
  window.solveSortingYard = solveSortingYard;

  /* =========================================================================
     CO-OP FACTORY MULTIPLAYER & LOBBY (Sky Strike Update Model — Zero Competition!)
     Connects to /ws/lobby, renders remote teammates in 3D across all islands,
     and syncs Sorting Yard belts, bridges, bitwise gates, workers, ROM & progress!
     ========================================================================= */
  const COOP_SERVER_KEY = 'burnout_server_url_v1';
  const COOP_NAME_KEY = 'burnout_coop_name_v1';
  const PEER_PALETTES = [
    { body: 0xf43f5e, trim: 0x9f1239, eye: 0xfef08a, ant: 0xfb7185 },
    { body: 0xa855f7, trim: 0x6b21a8, eye: 0x67e8f9, ant: 0xc084fc },
    { body: 0xf59e0b, trim: 0xb45309, eye: 0xffffff, ant: 0xfde047 },
    { body: 0x22c55e, trim: 0x15803d, eye: 0xfef08a, ant: 0x86efac },
    { body: 0xec4899, trim: 0x9d174d, eye: 0x67e8f9, ant: 0xf9a8d4 },
    { body: 0x06b6d4, trim: 0x155e75, eye: 0xfef08a, ant: 0x67e8f9 },
  ];

  const coop = {
    ws: null,
    connected: false,
    playerId: '',
    room: null,
    active: false,
    isHost: false,
    isCoopSession: false,
    pendingCreateCoop: false,
    pendingRoomCode: '',
    peers: new Map(), // peerId -> { id, name, char, label, pos, targetPos, vx, vz, rotY, targetRotY, walkCycle, island, carryMesh, carryKind, lastSeen, hasPose }
    poseTimer: 0,
    lastPx: null,
    lastPz: null,
    pulseTimer: 0,
    pendingEdits: [],
    lastRoomCode: '',
    reconnectTimer: null,
    reconnectDelay: 1200,
    manualLeave: false,
    serverRev: 0,
    serverHash: '',
    pingTimer: 0,
  };

  const btnCoop = document.getElementById('btn-coop');
  const coopBackdrop = document.getElementById('coop-backdrop');
  const btnCloseCoop = document.getElementById('btn-close-coop');
  const coopDotEl = document.getElementById('coop-dot');
  const coopServerIn = document.getElementById('coop-server-url');
  const btnCoopConnect = document.getElementById('btn-coop-connect');
  const coopNameIn = document.getElementById('coop-player-name');
  const coopMsgEl = document.getElementById('coop-msg');
  const coopSetupView = document.getElementById('coop-setup-view');
  const coopRoomView = document.getElementById('coop-room-view');
  const btnCoopCreate = document.getElementById('btn-coop-create');
  const btnCoopCreateSave = document.getElementById('btn-coop-create-save');
  const coopJoinCodeIn = document.getElementById('coop-join-code');
  const btnCoopJoin = document.getElementById('btn-coop-join');
  const btnCoopRefresh = document.getElementById('btn-coop-refresh');
  const coopRoomsList = document.getElementById('coop-rooms-list');
  const coopRoomCodeEl = document.getElementById('coop-room-code');
  const btnCoopCopy = document.getElementById('btn-coop-copy');
  const btnCoopStart = document.getElementById('btn-coop-start');
  const btnCoopLeave = document.getElementById('btn-coop-leave');
  const coopPlayersList = document.getElementById('coop-players-list');
  const btnCoopSave = document.getElementById('btn-coop-save');
  const coopSavedList = document.getElementById('coop-saved-list');
  const btnCoopSavedRefresh = document.getElementById('btn-coop-saved-refresh');

  function getCoopServerBase() {
    try {
      const saved = localStorage.getItem(COOP_SERVER_KEY);
      if (saved) return saved.replace(/\/+$/, '');
    } catch (_) {}
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      if (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1' && !location.hostname.endsWith('github.io')) {
        return location.origin;
      }
    }
    return 'https://bitcrush.dingbat.app';
  }

  function toCoopWsUrl(httpBase) {
    const b = (httpBase || '').trim().replace(/\/+$/, '');
    if (!b) return '';
    if (b.startsWith('ws://') || b.startsWith('wss://')) return `${b}/ws/lobby`;
    if (b.startsWith('https://')) return `wss://${b.slice(8)}/ws/lobby`;
    if (b.startsWith('http://')) return `ws://${b.slice(7)}/ws/lobby`;
    return `wss://${b}/ws/lobby`;
  }

  function setCoopMsg(txt, isErr = false) {
    if (!coopMsgEl) return;
    coopMsgEl.textContent = txt;
    coopMsgEl.classList.toggle('is-err', isErr);
  }

  function sendCoopRaw(obj) {
    if (coop.ws && coop.ws.readyState === WebSocket.OPEN) {
      coop.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  function isCoopTileEdit(payload) {
    if (!payload) return false;
    return payload.kind === 'tile_place' || payload.kind === 'tile_remove' || payload.kind === 'tile_update' || payload.kind === 'yard_clear';
  }

  function queueCoopEdit(payload) {
    if (!isCoopTileEdit(payload)) return;
    if (payload.kind === 'yard_clear') {
      coop.pendingEdits = [payload];
      return;
    }
    if (coop.pendingEdits.length >= 500) coop.pendingEdits.shift();
    coop.pendingEdits.push(payload);
  }

  function flushPendingCoopEdits() {
    if (!coop.room || !coop.connected || coop.pendingEdits.length === 0) return;
    const queued = coop.pendingEdits.splice(0, coop.pendingEdits.length);
    for (const payload of queued) {
      const wire = { ...payload };
      if (wire.type && wire.type !== 'sky_sync' && wire.type !== 'factory_sync') {
        wire.tileType = wire.type;
        delete wire.type;
      }
      sendCoopRaw({ ...wire, type: 'sky_sync', game: 'bit_factory' });
    }
  }

  function applyLocalTileEdit(msg) {
    if (!msg) return;
    if (msg.kind === 'yard_clear') {
      Array.from(reclaim.upperTiles.keys()).forEach((k) => { const [c, r] = k.split(',').map(Number); removeGridTile(c, r, 'upper'); });
      Array.from(reclaim.gridTiles.keys()).forEach((k) => { const [c, r] = k.split(',').map(Number); removeGridTile(c, r, 'ground'); });
    } else if (msg.kind === 'tile_place') {
      if (msg.col < 0 || msg.col >= GRID_COLS || msg.row < 0 || msg.row >= GRID_ROWS || isFixedGridCell(msg.col, msg.row)) return;
      placeGridTile(msg.col, msg.row, msg.type, Number(msg.dir) || 0, msg.rule || null, false);
    } else if (msg.kind === 'tile_remove') {
      removeGridTile(msg.col, msg.row, msg.layer || 'auto');
    } else if (msg.kind === 'tile_update') {
      const k = gridKey(msg.col, msg.row);
      const map = msg.layer === 'upper' ? reclaim.upperTiles : reclaim.gridTiles;
      const t = map.get(k);
      if (t) {
        if (msg.type && msg.type !== t.type) {
          t.type = msg.type;
          scene.remove(t.group);
          const ng = buildTileGeometryGroup(t.type, false, true);
          ng.position.copy(t.pos);
          scene.add(ng);
          t.group = ng;
        }
        t.dir = Number(msg.dir) || 0;
        t.group.rotation.y = DIRS[t.dir].rotY;
        if (msg.rule) t.rule = { op: msg.rule.op, param: msg.rule.param };
        if (t.label) {
          t_lbl(t);
          if (t.rule) t.label.sNode.textContent = formatGateRule(t.rule);
        }
      }
    }
  }

  function coopSend(payload) {
    if (!coop.room || !coop.connected) {
      if (coop.isCoopSession && isCoopTileEdit(payload)) queueCoopEdit(payload);
      return;
    }
    // Preserve envelope type='sky_sync'! Move tile `type` (e.g. 'cross', 'straight') to `tileType` so Go lobby never drops it.
    const wire = { ...payload };
    if (wire.type && wire.type !== 'sky_sync' && wire.type !== 'factory_sync') {
      wire.tileType = wire.type;
      delete wire.type;
    }
    if (!sendCoopRaw({ ...wire, type: 'sky_sync', game: 'bit_factory' })) {
      if (coop.isCoopSession && isCoopTileEdit(payload)) queueCoopEdit(payload);
    }
  }

  function coopBroadcastWorkers() {
    coopSend({
      kind: 'worker_sync',
      minions: reclaim.minions.length,
      forklifts: reclaim.forklifts.length,
      drones: reclaim.drones.length,
    });
  }

  function buildCoopSnapshot() {
    const ground = [];
    for (const t of reclaim.gridTiles.values()) {
      const rec = { c: t.col, r: t.row, t: t.type, d: t.dir };
      if (t.rule) rec.rule = { op: t.rule.op, param: t.rule.param };
      ground.push(rec);
    }
    const upper = [];
    for (const t of reclaim.upperTiles.values()) {
      upper.push({ c: t.col, r: t.row, t: t.type, d: t.dir });
    }
    const pads = [];
    for (const pad of unlockPads) {
      if (pad.paid > 0 || pad.done) pads.push({ id: pad.id, paid: pad.paid, done: !!pad.done });
    }
    const islands = ISLANDS.map((isl) => ({
      id: isl.id,
      unlocked: !!isl.unlocked,
      mastered: !!isl.mastered,
      ci: isl.contractIdx | 0,
      cp: isl.contractProg | 0,
    }));
    return {
      kind: 'snapshot',
      cash: Math.floor(state.cash),
      totalEarned: Math.floor(state.totalEarned),
      pads,
      islands,
      discovered: Array.from(state.discovered),
      ground,
      upper,
      minions: reclaim.minions.length,
      forklifts: reclaim.forklifts.length,
      drones: reclaim.drones.length,
      zerosBinned: reclaim.zerosBinned,
      flowElapsed: reclaim.flowElapsed,
    };
  }



  let yardBlocksSyncTimer = 0;
  let yardBlocksLastSig = '';

  function buildYardBlocksPayload() {
    const spoil = [];
    for (let i = 0; i < reclaim.spoilItems.length && i < 180; i++) {
      const it = reclaim.spoilItems[i];
      if (!it || !it.mesh) continue;
      spoil.push({
        k: it.kind,
        x: Math.round(it.mesh.position.x * 100) / 100,
        y: Math.round(it.mesh.position.y * 100) / 100,
        z: Math.round(it.mesh.position.z * 100) / 100,
      });
    }
    const clogs = {};
    for (const [k, pile] of reclaim.clogPiles.entries()) {
      if (pile && Array.isArray(pile.items) && pile.items.length > 0) {
        clogs[k] = pile.items.slice(0, 64).map((x) => x.kind);
      }
    }
    return { spoil, clogs };
  }

  function applyServerYardBlocks(spoil, clogs) {
    if (ISLANDS[9] && ISLANDS[9].disabled) return;
    if (Array.isArray(spoil)) {
      while (reclaim.spoilItems.length > 0) {
        const old = reclaim.spoilItems.pop();
        if (old && old.mesh) scene.remove(old.mesh);
      }
      for (let i = 0; i < spoil.length && i < 180; i++) {
        const rec = spoil[i];
        if (!rec || !BIT_DEF[rec.k]) continue;
        const mesh = createBitMesh(rec.k);
        mesh.position.set(rec.x, rec.y, rec.z);
        scene.add(mesh);
        reclaim.spoilItems.push({ kind: rec.k, mesh, pos: new THREE.Vector3(rec.x, rec.y, rec.z), vel: new THREE.Vector3(0, 0, 0), rot: new THREE.Vector3(0, 0, 0), angVel: new THREE.Vector3(0, 0, 0), mass: blockPhysicsMass(rec.k), escaped: true, settled: true, sleepT: 0, age: 1.0, ready: true });
      }
      if (reclaim.spoilLabel) {
        reclaim.spoilLabel.tNode.textContent = `ZERO BIN & DUMP BUNKER (${reclaim.zerosBinned} binned · ${reclaim.spoilItems.length} unsorted)`;
      }
    }
    if (clogs && typeof clogs === 'object') {
      const wantKeys = new Set(Object.keys(clogs));
      for (const [k, pile] of Array.from(reclaim.clogPiles.entries())) {
        if (!wantKeys.has(k)) {
          while (pile.items.length) {
            const it = pile.items.pop();
            if (it && it.mesh) scene.remove(it.mesh);
          }
          if (pile.label && pile.label.el) pile.label.el.remove();
          reclaim.clogPiles.delete(k);
        }
      }
      for (const [k, list] of Object.entries(clogs)) {
        if (!Array.isArray(list) || list.length === 0) continue;
        const [col, row] = k.split(',').map(Number);
        let pile = reclaim.clogPiles.get(k);
        if (!pile) {
          const pos = cellWorldPos(col, row);
          const lbl = createWorldLabel(new THREE.Vector3(pos.x, 2.2, pos.z), `CLOG PILE (${list.length})`, 'Spilled! Connect belt or scoop!', '', '#ef4444');
          pile = { col, row, pos, items: [], label: lbl };
          reclaim.clogPiles.set(k, pile);
        }
        const same = pile.items.length === list.length && pile.items.every((it, i) => it.kind === list[i]);
        if (!same) {
          while (pile.items.length) {
            const old = pile.items.pop();
            if (old && old.mesh) scene.remove(old.mesh);
          }
          list.forEach((kind, idx) => {
            if (!BIT_DEF[kind]) return;
            const mesh = createBitMesh(kind);
            const sc = BIT_DEF[kind].scale || 1;
            const h = Math.sin((idx + 1) * 19.13 + (pile.pos.x + pile.pos.z) * 41.7) * 29311.73;
            const frac = h - Math.floor(h);
            const layer = Math.floor(idx / 6);
            const r = Math.min(1.15, (0.22 + (idx % 6) * 0.15 + frac * 0.24) * (1 - Math.min(0.4, layer * 0.08)));
            const ang = idx * 2.39996 + (frac - 0.5) * 0.9;
            const oy = 0.26 * sc + layer * 0.42 * sc;
            mesh.position.set(pile.pos.x + Math.cos(ang) * r, oy, pile.pos.z + Math.sin(ang) * r);
            mesh.rotation.set((frac - 0.5) * 0.34, ang, (0.5 - frac) * 0.34);
            scene.add(mesh);
            pile.items.push({ kind, mesh, ready: true });
          });
          if (pile.label) pile.label.tNode.textContent = `CLOG PILE (${pile.items.length})`;
        }
      }
    }
  }

  function tickYardBlocksCoopSync(dt) {
    if (!coop.room || !coop.connected) return;
    coop.pingTimer += dt;
    if (coop.pingTimer >= 3.0) {
      coop.pingTimer = 0;
      coopSend({ kind: 'state_ping', clientRev: coop.serverRev || 0, clientHash: coop.serverHash || '' });
    }
    yardBlocksSyncTimer += dt;
    if (yardBlocksSyncTimer < 0.25) return;
    yardBlocksSyncTimer = 0;
    const isPushing = (reclaim.dozer && reclaim.dozer.piloted) || (reclaim.loader && reclaim.loader.piloted);
    if (!coop.isHost && !isPushing) return;
    const payload = buildYardBlocksPayload();
    const sig = `${payload.spoil.length}:${payload.spoil.slice(0, 6).map((b) => `${b.x},${b.z}`).join('|')}:${Object.keys(payload.clogs).length}`;
    if (sig === yardBlocksLastSig) return;
    yardBlocksLastSig = sig;
    coopSend({ kind: 'yard_blocks_sync', ...payload });
  }

  function applyServerMachineState(ms) {
    if (!ms || !ms.id) return;
    const m = machines.find((x) => x.id === ms.id);
    if (!m) return;
    if (Array.isArray(ms.inQueue)) m.inQueue = ms.inQueue.slice();
    else m.inQueue = [];
    m.slotA = ms.slotA || null;
    m.slotB = ms.slotB || null;
    if (typeof ms.clogged === 'boolean') {
      const wasClogged = !!m.malfunction;
      const outLen = Array.isArray(ms.out) ? ms.out.length : 0;
      const reason = (ms.clogged && outLen < 4) ? 'sabotage' : 'clog';
      if (ms.clogged) {
        if (!wasClogged || m.malfunctionReason !== reason) {
          setMachineMalfunction(m, true, reason);
        }
        if (!wasClogged) {
          sfxGateZero(m.pos);
          spawnFloatText(
            new THREE.Vector3(m.pos.x, (m.pos.y || 0) + 2.9, m.pos.z),
            reason === 'sabotage' ? '🕵️ FAULTED — Press [R] for Logic Repair!' : '⚠ CLOGGED! Pick up 4 blocks or press [R]!',
            '#ef4444'
          );
        }
      } else {
        const lockedLocal = (m._localFaultLockUntil && performance.now() < m._localFaultLockUntil)
          || m.malfunctionReason === 'assembly'
          || m.malfunctionReason === 'drift'
          || m.malfunctionReason === 'overheat';
        if (wasClogged && !lockedLocal) {
          setMachineMalfunction(m, false);
          sfxGateOk(m.pos);
          spawnFloatText(new THREE.Vector3(m.pos.x, (m.pos.y || 0) + 2.8, m.pos.z), '✓ MACHINE RESTORED!', '#34d399');
        }
      }
    }
    if (m.labelA && m.labelA.sNode) m.labelA.sNode.textContent = m.slotA && BIT_DEF[m.slotA] ? `Loaded: ${BIT_DEF[m.slotA].label}` : 'Empty';
    if (m.labelB && m.labelB.sNode) m.labelB.sNode.textContent = m.slotB && BIT_DEF[m.slotB] ? `Loaded: ${BIT_DEF[m.slotB].label}` : 'Empty';
    if (Array.isArray(m.outItems)) {
      const want = Array.isArray(ms.out) ? ms.out : [];
      const same = m.outItems.length === want.length && m.outItems.every((it, i) => it.kind === want[i]);
      if (!same) {
        while (m.outItems.length) {
          const old = m.outItems.pop();
          if (old && old.mesh) scene.remove(old.mesh);
        }
        want.forEach((kind, idx) => {
          if (!BIT_DEF[kind]) return;
          const mesh = createBitMesh(kind);
          const sc = BIT_DEF[kind].scale || 1;
          const h = Math.sin((idx + 1) * 12.9898 + (m.pos.x + m.pos.z) * 78.233) * 43758.5453;
          const frac = h - Math.floor(h);
          const layer = Math.floor(idx / 4);
          const r = Math.max(0.08, Math.min(0.76, (0.20 + (idx % 4) * 0.16 + frac * 0.18) * (1 - Math.min(0.45, layer * 0.08))));
          const ang = idx * 2.39996 + (frac - 0.5) * 0.7;
          mesh.position.set(
            m.outPos.x + Math.cos(ang) * r,
            0.28 * sc + layer * 0.44 * sc,
            m.outPos.z + Math.sin(ang) * r
          );
          mesh.rotation.set((frac - 0.5) * 0.26, ang, (0.5 - frac) * 0.24);
          scene.add(mesh);
          m.outItems.push({ kind, mesh, ready: true });
        });
      }
    }
  }

  function applyCoopSnapshot(snap, fromLocalSave = false) {
    if (!snap) return;
    if (!fromLocalSave && typeof hydrateServerGuiltAndPenalty === 'function') {
      hydrateServerGuiltAndPenalty(snap);
    }
    // 1. Hydrate shared Co-Op account (cash, islands, contracts, unlocked pads, discovered rules)
    if (Array.isArray(snap.islands)) {
      for (const si of snap.islands) {
        const isl = ISLANDS[si.id];
        if (!isl) continue;
        if (si.unlocked) {
          if (BRIDGE_BY_ISLAND[si.id]) openBridgeAndIsland(BRIDGE_BY_ISLAND[si.id], si.id, true);
          else {
            isl.unlocked = true;
            if (!isl._walkRectAdded) {
              isl._walkRectAdded = true;
              const baseY = isl.y || 0;
              addWalkRect(isl.cx - isl.w / 2 + 0.7, isl.cx + isl.w / 2 - 0.7, isl.cz - isl.d / 2 + 0.7, isl.cz + isl.d / 2 - 0.7, baseY, baseY);
            }
          }
        }
        if (si.mastered) isl.mastered = true;
        if (typeof si.ci === 'number') {
          if (si.ci > isl.contractIdx) {
            isl.contractIdx = si.ci;
            isl.contractProg = typeof si.cp === 'number' ? si.cp : 0;
          } else if (si.ci === isl.contractIdx && typeof si.cp === 'number' && si.cp > isl.contractProg) {
            isl.contractProg = si.cp;
          }
        }
      }
    }
    if (Array.isArray(snap.pads)) {
      const padMap = new Map(snap.pads.map((p) => [p.id, p]));
      for (let pass = 0; pass < 12; pass++) {
        let progressed = false;
        for (const pad of unlockPads) {
          const sp = padMap.get(pad.id);
          if (!sp) continue;
          if (sp.paid > pad.paid) {
            pad.paid = Math.min(pad.cost, sp.paid);
            pad.ring.setProgress(pad.paid / pad.cost);
            pad.label.sNode.textContent = `$${Math.max(0, pad.cost - pad.paid).toLocaleString()}`;
          }
          if (sp.done && !pad.done) {
            pad.paid = pad.cost;
            if (!pad.repeatable) { pad.done = true; setPadVisibility(pad, false); }
            try { pad.onUnlock(); } catch (_) {}
            progressed = true;
          }
        }
        if (!progressed) break;
      }
    }
    if (typeof snap.cash === 'number') state.cash = Math.max(0, snap.cash);
    if (typeof snap.totalEarned === 'number') state.totalEarned = Math.max(state.totalEarned, snap.totalEarned);
    if (Array.isArray(snap.discovered)) {
      snap.discovered.forEach((id) => state.discovered.add(id));
    }
    // 2. Hydrate shared Sorting Yard layout & workers (replaying any unsynced local edits on top!)
    if (Array.isArray(snap.ground)) {
      const hasLocalEdits = coop.pendingEdits.length > 0;
      const localTileCount = reclaim.gridTiles.size + reclaim.upperTiles.size;
      const snapEmpty = snap.ground.length === 0 && (!Array.isArray(snap.upper) || snap.upper.length === 0);
      const keepEmptyHost = !fromLocalSave && snapEmpty && (hasLocalEdits || localTileCount > 0);
      if (!keepEmptyHost) {
        const diffTileLayer = (existingMap, incomingList, layer) => {
          const want = new Map();
          if (Array.isArray(incomingList)) {
            for (const rec of incomingList) {
              if (rec.c < 0 || rec.c >= GRID_COLS || rec.r < 0 || rec.r >= GRID_ROWS || isFixedGridCell(rec.c, rec.r)) continue;
              want.set(gridKey(rec.c, rec.r), rec);
            }
          }
          for (const k of Array.from(existingMap.keys())) {
            if (!want.has(k)) {
              const [c, r] = k.split(',').map(Number);
              removeGridTile(c, r, layer);
            }
          }
          for (const [k, rec] of want.entries()) {
            const cur = existingMap.get(k);
            const nd = Number(rec.d) || 0;
            const nRule = rec.rule || null;
            const sameRule = (!cur || !cur.rule) && !nRule
              ? true
              : !!(cur && cur.rule && nRule && cur.rule.op === nRule.op && cur.rule.param === nRule.param);
            if (cur && cur.type === rec.t && cur.dir === nd && sameRule) continue;
            if (cur) removeGridTile(rec.c, rec.r, layer);
            placeGridTile(rec.c, rec.r, rec.t, nd, nRule, false);
          }
        };
        diffTileLayer(reclaim.upperTiles, snap.upper || [], 'upper');
        diffTileLayer(reclaim.gridTiles, snap.ground, 'ground');
      }
      if (hasLocalEdits) {
        for (const ed of coop.pendingEdits) applyLocalTileEdit(ed);
        flushPendingCoopEdits();
      }
    }
    if (!fromLocalSave) {
      coopRoomHydrated = true;
      saveCoopRoomState(true);
    }
    if (snap.machines && typeof snap.machines === 'object') {
      Object.values(snap.machines).forEach((ms) => applyServerMachineState(ms));
    }
    if (Array.isArray(snap.spoil) || (snap.clogs && typeof snap.clogs === 'object')) {
      applyServerYardBlocks(snap.spoil, snap.clogs);
    }
    applyWorkerCounts(snap.minions, snap.forklifts, snap.drones);
    if (typeof snap.zerosBinned === 'number') reclaim.zerosBinned = Math.max(reclaim.zerosBinned, snap.zerosBinned);
    if (typeof snap.flowElapsed === 'number') reclaim.flowElapsed = snap.flowElapsed;
    refreshDockLabels();
    refreshSkillPadLabels();
    renderBuilderUI();
    checkReclaimPass();
    updateHUD();
    updateGoal();
  }

  function applyWorkerCounts(mCnt, fCnt, dCnt) {
    const wm = Math.min(MAX_YARD_MINIONS, Math.max(0, Number(mCnt) || 0));
    const wf = Math.min(MAX_YARD_FORKLIFTS, Math.max(0, Number(fCnt) || 0));
    const wd = Math.min(MAX_YARD_DRONES, Math.max(0, Number(dCnt) || 0));
    while (reclaim.minions.length < wm) hireReclaimMinion(true);
    while (reclaim.minions.length > wm) removeReclaimMinion(true);
    while (reclaim.forklifts.length < wf) hireReclaimForklift(true);
    while (reclaim.forklifts.length > wf) removeReclaimForklift(true);
    while (reclaim.drones.length < wd) hireReclaimDrone(true);
    while (reclaim.drones.length > wd) removeReclaimDrone(true);
    renderBuilderUI();
  }

  function ensurePeerAvatar(peerId, name) {
    let p = coop.peers.get(peerId);
    if (p) {
      if (name && p.name !== name) {
        p.name = name;
        if (p.label) p.label.tNode.textContent = `🤝 ${name}`;
      }
      return p;
    }
    const pal = PEER_PALETTES[coop.peers.size % PEER_PALETTES.length];
    const ch = createRobot({ bodyColor: pal.body, trimColor: pal.trim, eyeColor: pal.eye, antennaColor: pal.ant, scale: 1.05 });
    ch.root.position.set(ISLANDS[0].cx, 0, ISLANDS[0].cz + 2);
    scene.add(ch.root);
    const lbl = createWorldLabel(new THREE.Vector3(ISLANDS[0].cx, 3.0, ISLANDS[0].cz + 2), `🤝 ${name || 'Builder'}`, 'Co-Op Teammate', 'portal');
    p = {
      id: peerId,
      name: name || 'Builder',
      char: ch,
      label: lbl,
      pos: new THREE.Vector3(ISLANDS[0].cx, 0, ISLANDS[0].cz + 2),
      targetPos: new THREE.Vector3(ISLANDS[0].cx, 0, ISLANDS[0].cz + 2),
      vx: 0,
      vz: 0,
      rotY: 0,
      targetRotY: 0,
      walkCycle: 0,
      island: 0,
      carryMesh: null,
      carryKind: null,
      lastSeen: performance.now(),
      hasPose: false,
      veh: '',
    };
    coop.peers.set(peerId, p);
    return p;
  }

  function removePeerAvatar(peerId) {
    const p = coop.peers.get(peerId);
    if (!p) return;
    if (p.carryMesh) scene.remove(p.carryMesh);
    if (p.char && p.char.root) scene.remove(p.char.root);
    if (p.label && p.label.el) p.label.el.remove();
    const wIdx = worldLabels.indexOf(p.label);
    if (wIdx >= 0) worldLabels.splice(wIdx, 1);
    coop.peers.delete(peerId);
  }

  function clearAllPeers() {
    Array.from(coop.peers.keys()).forEach(removePeerAvatar);
  }

  function updateCoopHudBadge() {
    if (!btnCoop) return;
    if (coop.room) {
      const cnt = (coop.room.players || []).length;
      btnCoop.textContent = `🤝 ${coop.room.code} · ${cnt}`;
      btnCoop.classList.add('online');
    } else {
      btnCoop.textContent = '🤝 Co-Op';
      btnCoop.classList.remove('online');
    }
  }

  function renderCoopRooms(rooms) {
    if (!coopRoomsList) return;
    coopRoomsList.replaceChildren();
    const list = (rooms || []).filter((r) => r.rules === 'coop' || r.mode === 7);
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'insp-hint';
      empty.textContent = 'No open Co-Op Factory rooms yet — click Create Co-Op Factory to host one!';
      coopRoomsList.appendChild(empty);
      return;
    }
    list.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'coop-list-item';
      const info = document.createElement('span');
      info.textContent = `🏭 ${r.code} · Host: ${r.host_name} (${r.player_count}/8)`;
      const jBtn = document.createElement('button');
      jBtn.type = 'button'; jBtn.className = 'hud-btn accent';
      jBtn.textContent = 'Join';
      jBtn.addEventListener('click', () => {
        const nm = (coopNameIn && coopNameIn.value.trim()) || 'Builder';
        try { localStorage.setItem(COOP_NAME_KEY, nm); } catch (_) {}
        window.location.href = `bit_factory.html?room=${encodeURIComponent(r.code)}&name=${encodeURIComponent(nm)}`;
      });
      row.appendChild(info); row.appendChild(jBtn);
      coopRoomsList.appendChild(row);
    });
  }

  function renderCoopView() {
    updateCoopHudBadge();
    if (!coopSetupView || !coopRoomView) return;
    if (!coop.room) {
      coopSetupView.hidden = false;
      coopRoomView.hidden = true;
      return;
    }
    coopSetupView.hidden = true;
    coopRoomView.hidden = false;
    if (coopRoomCodeEl) coopRoomCodeEl.textContent = coop.room.code || '----';
    const me = (coop.room.players || []).find((pl) => pl.id === coop.playerId);
    coop.isHost = !!(me && me.host);
    if (btnCoopStart) {
      btnCoopStart.hidden = !(coop.isHost && coop.room.status !== 'playing');
    }
    if (coopPlayersList) {
      coopPlayersList.replaceChildren();
      (coop.room.players || []).forEach((pl) => {
        const row = document.createElement('div');
        row.className = 'coop-list-item';
        const peer = coop.peers.get(pl.id);
        const locIdx = pl.id === coop.playerId ? state.curIslandId : (peer ? peer.island : 9);
        const locName = ISLANDS[locIdx] ? ISLANDS[locIdx].name : 'FACTORY';
        const left = document.createElement('span');
        left.textContent = `${pl.host ? '👑 ' : '🤖 '}${pl.name}${pl.id === coop.playerId ? ' (You)' : ''}`;
        const right = document.createElement('span');
        right.textContent = locName;
        row.appendChild(left); row.appendChild(right);
        coopPlayersList.appendChild(row);
      });
    }
  }

  function handleFactorySync(msg) {
    if (!msg || msg.game !== 'bit_factory') return;
    const fromId = msg.from_id || '';
    const fromName = msg.from_name || 'Teammate';
    switch (msg.kind) {
      case 'pose': {
        if (!fromId) return;
        const p = ensurePeerAvatar(fromId, fromName);
        const nx = Number(msg.x) || 0, nz = Number(msg.z) || 0;
        const jumpDist = Math.hypot(nx - p.pos.x, nz - p.pos.z);
        p.targetPos.set(nx, 0, nz);
        if (!p.hasPose || jumpDist > 14) {
          p.pos.set(nx, 0, nz);
          p.rotY = Number(msg.rotY) || 0;
          p.hasPose = true;
        }
        p.vx = Number(msg.vx) || 0;
        p.vz = Number(msg.vz) || 0;
        p.targetRotY = Number(msg.rotY) || 0;
        p.island = Number(msg.island) || 0;
        p.veh = typeof msg.veh === 'string' ? msg.veh : '';
        p.lastSeen = performance.now();
        if (p.label) {
          const vTag = p.veh === 'loader' ? '🚜 Driving Loader' : p.veh === 'dozer' ? '🚧 Driving Dozer' : p.veh === 'mech' ? '🤖 Driving Mech' : '';
          p.label.sNode.textContent = msg.building ? '🏗️ Building...' : (vTag || (ISLANDS[p.island] ? ISLANDS[p.island].name : 'Co-Op'));
        }
        const wantCarry = msg.carryTop || null;
        if (wantCarry !== p.carryKind) {
          if (p.carryMesh) { scene.remove(p.carryMesh); p.carryMesh = null; }
          p.carryKind = wantCarry;
          if (wantCarry && BIT_DEF[wantCarry]) {
            p.carryMesh = createBitMesh(wantCarry);
            scene.add(p.carryMesh);
          }
        }
        break;
      }
      case 'tile_place': {
        if (typeof msg.rev === 'number') coop.serverRev = Math.max(coop.serverRev, msg.rev);
        const tt = msg.tileType || (msg.type !== 'sky_sync' && msg.type !== 'factory_sync' ? msg.type : '');
        if (!tt || msg.col < 0 || msg.col >= GRID_COLS || msg.row < 0 || msg.row >= GRID_ROWS || isFixedGridCell(msg.col, msg.row)) return;
        placeGridTile(msg.col, msg.row, tt, Number(msg.dir) || 0, msg.rule || null, false);
        saveSortingYardMap();
        break;
      }
      case 'tile_remove': {
        removeGridTile(msg.col, msg.row, msg.layer || 'auto');
        saveSortingYardMap();
        break;
      }
      case 'tile_update': {
        const k = gridKey(msg.col, msg.row);
        const map = msg.layer === 'upper' ? reclaim.upperTiles : reclaim.gridTiles;
        const t = map.get(k);
        if (t) {
          const nt = msg.tileType || (msg.type !== 'sky_sync' && msg.type !== 'factory_sync' ? msg.type : '');
          if (nt && nt !== t.type) {
            t.type = nt;
            scene.remove(t.group);
            const ng = buildTileGeometryGroup(t.type, false, true);
            ng.position.copy(t.pos);
            scene.add(ng);
            t.group = ng;
          }
          t.dir = Number(msg.dir) || 0;
          t.group.rotation.y = DIRS[t.dir].rotY;
          if (msg.rule) t.rule = { op: msg.rule.op, param: msg.rule.param };
          if (t.label) {
            t_lbl(t);
            if (t.rule) t.label.sNode.textContent = formatGateRule(t.rule);
          }
          saveSortingYardMap();
        }
        break;
      }
      case 'yard_clear': {
        Array.from(reclaim.upperTiles.keys()).forEach((k) => { const [c, r] = k.split(',').map(Number); removeGridTile(c, r, 'upper'); });
        Array.from(reclaim.gridTiles.keys()).forEach((k) => { const [c, r] = k.split(',').map(Number); removeGridTile(c, r, 'ground'); });
        saveSortingYardMap();
        break;
      }
      case 'yard_blocks_state': {
        if (typeof msg.rev === 'number') coop.serverRev = Math.max(coop.serverRev, msg.rev);
        applyServerYardBlocks(msg.spoil, msg.clogs);
        break;
      }
      case 'machine_state': {
        if (typeof msg.rev === 'number') coop.serverRev = Math.max(coop.serverRev, msg.rev);
        if (msg.machine) applyServerMachineState(msg.machine);
        break;
      }
      case 'machine_take_ok': {
        if (typeof msg.rev === 'number') coop.serverRev = Math.max(coop.serverRev, msg.rev);
        if (msg.itemKind && BIT_DEF[msg.itemKind]) {
          const m = machines.find((x) => x.id === msg.id);
          const fromPos = m && m.outPos ? new THREE.Vector3(m.outPos.x, 0.7, m.outPos.z) : new THREE.Vector3(player.pos.x, 1.0, player.pos.z);
          addToStack(player, msg.itemKind, fromPos);
          sfxPickup(player.stack.length, fromPos);
          updateHUD();
        }
        break;
      }
      case 'worker_sync': {
        applyWorkerCounts(msg.minions, msg.forklifts, msg.drones);
        saveSortingYardMap();
        break;
      }
      case 'rom_push': {
        if (msg.itemKind && BIT_DEF[msg.itemKind]) pushToRomPad(msg.itemKind, reclaim.romPos);
        break;
      }
      case 'snapshot_req': {
        // Go server answers snapshot_req authoritatively — clients never push local snapshots over the server
        break;
      }
      case 'state_diff':
      case 'snapshot': {
        if (typeof msg.hash === 'string' && msg.hash) coop.serverHash = msg.hash;
        if (msg.authoritative) {
          if (typeof msg.rev === 'number') coop.serverRev = msg.rev;
          applyCoopSnapshot(msg);
        }
        break;
      }
      case 'cash_delta': {
        const d = Number(msg.delta) || 0;
        if (d !== 0) {
          state.cash = Math.max(0, state.cash + d);
          if (d > 0) state.totalEarned += d;
          updateHUD();
        }
        break;
      }
      case 'pad_fund': {
        const pad = unlockPads.find((u) => u.id === msg.padId);
        const ch = Number(msg.chunk) || 0;
        if (ch > 0) state.cash = Math.max(0, state.cash - ch);
        if (pad) {
          pad.paid = Math.min(pad.cost, Math.max(pad.paid, Number(msg.paid) || 0));
          pad.ring.setProgress(pad.paid / pad.cost);
          pad.label.sNode.textContent = `$${Math.max(0, pad.cost - pad.paid).toLocaleString()}`;
          if ((msg.done || msg.justUnlocked || pad.paid >= pad.cost) && !pad.done) {
            sfxUnlock();
            if (!pad.repeatable) { pad.done = true; setPadVisibility(pad, false); }
            try { pad.onUnlock(); } catch (_) {}
            spawnBuildBurst(pad.pos);
          }
        }
        updateHUD();
        updateGoal();
        break;
      }
      case 'dock_deliver': {
        const dock = shipDocks.find((d) => d.islandId === msg.islandId);
        if (dock && msg.itemKind && BIT_DEF[msg.itemKind]) {
          deliverToDock(dock, msg.itemKind, true);
        }
        break;
      }
      case 'machine_sabotage': {
        const m = machines.find((x) => x.id === msg.id);
        if (m && m.unlocked) {
          setMachineMalfunction(m, true, 'sabotage');
          sfxGateZero(m.pos);
          spawnFloatText(new THREE.Vector3(player.pos.x, 3.4, player.pos.z), '⚠ A MACHINE WAS SABOTAGED! Check Factory Map!', '#f43f5e');
        }
        break;
      }
      case 'meeting_start': {
        if (typeof openEmergencyMeeting === 'function') openEmergencyMeeting(msg.caller || fromName, msg.clues || '', true);
        break;
      }
      case 'meeting_vote': {
        if (typeof recordMeetingVote === 'function') recordMeetingVote(msg.voterId || fromId, msg.targetId);
        break;
      }
      case 'meeting_verdict': {
        if (typeof handleRemoteMeetingVerdict === 'function') handleRemoteMeetingVerdict(msg);
        break;
      }
      case 'machine_repair': {
        const m = machines.find((x) => x.id === msg.id);
        if (m) {
          setMachineMalfunction(m, false);
          sfxGateOk(m.pos);
        }
        break;
      }
      case 'veh_anim': {
        if (msg.veh === 'loader' && reclaim.loader && !reclaim.loader.piloted) {
          if (msg.anim === 'scoop') reclaim.loader.scoopAnim = 1.0;
          else if (msg.anim === 'dump') reclaim.loader.dumpAnim = 1.0;
        } else if (msg.veh === 'dozer' && reclaim.dozer && !reclaim.dozer.piloted) {
          if (msg.anim === 'shove') reclaim.dozer.shoveAnim = 1.0;
        }
        break;
      }
    }
  }

  const BPN1_OP_FACTORY_POSE = 0x40;
  const BPN1_OP_FACTORY_DELTA = 0x41;
  const BPN1_VEH_ENUM = ['', 'loader', 'dozer', 'mech', 'stacker', 'titan', 'forklift'];
  const bpnTextDec = new TextDecoder();
  const bpnPoseFrame = new Uint8Array(16 + 18 + 8);
  const bpnPoseDV = new DataView(bpnPoseFrame.buffer);

  // Tiny fixed 42-byte BPN1 move packet (Sky Strike 40 Hz pattern: zero strings, zero allocations)
  function encodeBpnFactoryPose(x, z, vx, vz, rotY, island, carryCount, building, veh, carryKind) {
    bpnPoseFrame[0] = 0x42; // 'B'
    bpnPoseFrame[1] = 0x50; // 'P'
    bpnPoseFrame[2] = 1;    // version
    bpnPoseFrame[3] = BPN1_GAME_BIT_FACTORY;
    bpnPoseFrame[4] = BPN1_OP_FACTORY_POSE;
    bpnPoseFrame[5] = BPN1_FLAG_TAGGED;
    bpnPoseFrame[6] = 0;
    bpnPoseFrame[7] = 0;
    bpnPoseDV.setUint32(8, bpnSessionId, true);
    bpnPoseDV.setUint32(12, (++bpnSeq) >>> 0, true);

    bpnPoseDV.setFloat32(16, x, true);
    bpnPoseDV.setFloat32(20, z, true);
    bpnPoseDV.setInt16(24, Math.max(-32768, Math.min(32767, Math.round(vx * 100))), true);
    bpnPoseDV.setInt16(26, Math.max(-32768, Math.min(32767, Math.round(vz * 100))), true);
    bpnPoseDV.setInt16(28, Math.max(-32768, Math.min(32767, Math.round(rotY * 1000))), true);
    bpnPoseFrame[30] = island & 0xff;
    bpnPoseFrame[31] = Math.min(255, carryCount | 0);
    const vehIdx = Math.max(0, BPN1_VEH_ENUM.indexOf(veh || ''));
    bpnPoseFrame[32] = (building ? 1 : 0) | ((vehIdx & 0x07) << 1);
    const ckIdx = carryKind ? BIT_KIND_LIST.indexOf(carryKind) : -1;
    bpnPoseFrame[33] = (ckIdx >= 0 && ckIdx < 255) ? ckIdx : 0xff;

    const crc = bpnCrc32(bpnPoseFrame, 34);
    bpnPoseDV.setUint32(34, crc, true);
    bpnPoseDV.setUint32(38, 0, true);
    return bpnPoseFrame;
  }

  function applyRemotePeerPose(pid, pname, nx, nz, vx, vz, rotY, island, pflags, carryKindIdx) {
    if (!pid || pid === coop.playerId) return;
    const building = (pflags & 1) !== 0;
    const veh = BPN1_VEH_ENUM[(pflags >> 1) & 0x07] || '';
    const carryKind = (carryKindIdx !== 0xff && BIT_KIND_LIST[carryKindIdx]) ? BIT_KIND_LIST[carryKindIdx] : null;
    const p = ensurePeerAvatar(pid, pname || 'Teammate');
    const jumpDist = Math.hypot(nx - p.pos.x, nz - p.pos.z);
    p.targetPos.set(nx, 0, nz);
    if (!p.hasPose || jumpDist > 14) {
      p.pos.set(nx, 0, nz);
      p.rotY = rotY;
      p.hasPose = true;
    }
    p.vx = vx;
    p.vz = vz;
    p.targetRotY = rotY;
    p.island = island;
    p.veh = veh;
    p.lastSeen = performance.now();
    if (p.label) {
      const vTag = p.veh === 'loader' ? '🚜 Driving Loader'
        : p.veh === 'dozer' ? '🚧 Driving Dozer'
        : p.veh === 'mech' ? '🤖 Driving Mech'
        : p.veh === 'forklift' ? '🏗️ Driving Forklift' : '';
      p.label.sNode.textContent = building ? '🏗️ Building...' : (vTag || (ISLANDS[p.island] ? ISLANDS[p.island].name : 'Co-Op'));
    }
    if (carryKind !== p.carryKind) {
      if (p.carryMesh) { scene.remove(p.carryMesh); p.carryMesh = null; }
      p.carryKind = carryKind;
      if (carryKind && BIT_DEF[carryKind]) {
        p.carryMesh = createBitMesh(carryKind);
        scene.add(p.carryMesh);
      }
    }
  }

  function handleBpnFactoryBinary(arrayBuf) {
    const frame = new Uint8Array(arrayBuf);
    if (frame.length < 24) return;
    if (frame[0] !== 0x42 || frame[1] !== 0x50 || frame[2] !== 1) return;
    if (frame[3] !== BPN1_GAME_BIT_FACTORY) return;
    const op = frame[4];
    const dv = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    const tagged = (frame[5] & BPN1_FLAG_TAGGED) !== 0;
    const payloadEnd = tagged ? frame.length - 8 : frame.length;
    if (payloadEnd < 16) return;
    if (tagged) {
      const wantCrc = dv.getUint32(payloadEnd, true);
      if (wantCrc !== bpnCrc32(frame, payloadEnd)) return;
    }

    // Fast path: 40 Hz relayed 42-byte move packet (zero server-tick delay)
    if (op === BPN1_OP_FACTORY_POSE) {
      if (payloadEnd < 16 + 18) return;
      const slotId = frame[6];
      const rp = coop.room && Array.isArray(coop.room.players) ? coop.room.players[slotId] : null;
      if (!rp || !rp.id || rp.id === coop.playerId) return;
      const nx = dv.getFloat32(16, true);
      const nz = dv.getFloat32(20, true);
      const vx = dv.getInt16(24, true) / 100;
      const vz = dv.getInt16(26, true) / 100;
      const rotY = dv.getInt16(28, true) / 1000;
      const island = frame[30];
      const pflags = frame[32];
      const carryKindIdx = frame[33];
      applyRemotePeerPose(rp.id, rp.name, nx, nz, vx, vz, rotY, island, pflags, carryKindIdx);
      return;
    }

    if (op !== BPN1_OP_FACTORY_DELTA || payloadEnd < 16 + 12) return;

    let o = 16;
    const readStr = () => {
      if (o >= payloadEnd) return '';
      const n = frame[o++];
      if (o + n > payloadEnd) { o = payloadEnd; return ''; }
      const s = bpnTextDec.decode(frame.subarray(o, o + n));
      o += n;
      return s;
    };

    const revLo = dv.getUint32(o, true); o += 4;
    const revHi = dv.getUint32(o, true); o += 4;
    const rev = revLo + revHi * 4294967296;
    const deltaFlags = dv.getUint32(o, true); o += 4;
    if (rev > (coop.serverRev || 0)) coop.serverRev = rev;

    // 1. Authoritative server player roster snapshot (sent on join/leave)
    if ((deltaFlags & 1) !== 0 && o < payloadEnd) {
      const pCount = frame[o++];
      const seenIds = new Set();
      for (let i = 0; i < pCount && o < payloadEnd; i++) {
        const pid = readStr();
        const pname = readStr() || 'Teammate';
        if (o + 24 > payloadEnd) break;
        const nx = dv.getFloat32(o, true); o += 4;
        const nz = dv.getFloat32(o, true); o += 4;
        const vx = dv.getFloat32(o, true); o += 4;
        const vz = dv.getFloat32(o, true); o += 4;
        const rotY = dv.getFloat32(o, true); o += 4;
        const island = frame[o++];
        const _carryCount = frame[o++];
        const pflags = frame[o++];
        const carryKindIdx = frame[o++];
        if (!pid) continue;
        seenIds.add(pid);
        applyRemotePeerPose(pid, pname, nx, nz, vx, vz, rotY, island, pflags, carryKindIdx);
      }
      for (const id of Array.from(coop.peers.keys())) {
        if (!seenIds.has(id)) removePeerAvatar(id);
      }
    }

    // 2. Authoritative server machine diffs
    if ((deltaFlags & 2) !== 0 && o < payloadEnd) {
      const mCount = frame[o++];
      for (let i = 0; i < mCount && o < payloadEnd; i++) {
        const id = readStr();
        const type = readStr();
        const clogged = o < payloadEnd ? frame[o++] !== 0 : false;
        const slotA = readStr();
        const slotB = readStr();
        const inN = o < payloadEnd ? frame[o++] : 0;
        const inQueue = [];
        for (let k = 0; k < inN; k++) inQueue.push(readStr());
        const outN = o < payloadEnd ? frame[o++] : 0;
        const out = [];
        for (let k = 0; k < outN; k++) out.push(readStr());
        if (id) applyServerMachineState({ id, type, clogged, slotA, slotB, inQueue, out });
      }
    }

    // 3. Authoritative server world snapshot diff
    if ((deltaFlags & 4) !== 0 && o + 4 <= payloadEnd) {
      const jsonLen = dv.getUint32(o, true); o += 4;
      if (jsonLen > 0 && o + jsonLen <= payloadEnd) {
        try {
          const snap = JSON.parse(bpnTextDec.decode(frame.subarray(o, o + jsonLen)));
          applyCoopSnapshot(snap, false);
        } catch (_) {}
      }
    }
  }

  function connectCoopLobby(explicitUrl) {
    const base = (explicitUrl != null ? explicitUrl : (coopServerIn ? coopServerIn.value : '')).trim().replace(/\/+$/, '') || getCoopServerBase();
    try { localStorage.setItem(COOP_SERVER_KEY, base); } catch (_) {}
    if (coopServerIn) coopServerIn.value = base;
    if (coop.ws) { try { coop.ws.close(); } catch (_) {} coop.ws = null; }
    const wsUrl = toCoopWsUrl(base);
    setCoopMsg(`Connecting to ${wsUrl}…`);
    if (coopDotEl) coopDotEl.textContent = '⚪';

    if (coop.reconnectTimer) { clearTimeout(coop.reconnectTimer); coop.reconnectTimer = null; }
    coop.manualLeave = false;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';
    coop.ws = ws;
    ws.addEventListener('open', () => {
      coop.connected = true;
      coop.reconnectDelay = 1200;
      if (coopDotEl) coopDotEl.textContent = '🟢';
      setCoopMsg('Connected! Create a Co-Op Factory or join a 4-letter code.');
      sendCoopRaw({ type: 'list_rooms' });
      if (coop.pendingRoomCode) {
        const code = coop.pendingRoomCode;
        const nm = (coopNameIn && coopNameIn.value.trim()) || 'Builder';
        coop.pendingRoomCode = '';
        sendCoopRaw({ type: 'join', code, name: nm });
      } else if (coop.pendingCreateCoop) {
        const nm = (coopNameIn && coopNameIn.value.trim()) || 'Builder';
        coop.pendingCreateCoop = false;
        sendCoopRaw({ type: 'create', mode: 7, rules: 'coop', name: nm });
      }
    });
    ws.addEventListener('close', () => {
      if (coop.ws !== ws) return;
      coop.ws = null;
      coop.connected = false;
      if (coop.room && coop.room.code) coop.lastRoomCode = coop.room.code;
      coop.room = null;
      coop.active = false;
      clearAllPeers();
      if (coopDotEl) coopDotEl.textContent = '⚪';
      renderCoopView();
      if (coop.isCoopSession && !coop.manualLeave) {
        if (coop.lastRoomCode && !coop.pendingRoomCode) coop.pendingRoomCode = coop.lastRoomCode;
        const wait = coop.reconnectDelay;
        coop.reconnectDelay = Math.min(10000, Math.round(coop.reconnectDelay * 1.8));
        setCoopMsg(`Connection lost — reconnecting in ${(wait / 1000).toFixed(1)}s… (${coop.pendingEdits.length} queued edits safe)`, true);
        coop.reconnectTimer = setTimeout(() => {
          coop.reconnectTimer = null;
          connectCoopLobby(base);
        }, wait);
      } else {
        setCoopMsg('Disconnected from lobby server.', true);
      }
    });
    ws.addEventListener('error', () => {
      setCoopMsg(`Could not reach ${wsUrl}.`, true);
    });
    ws.addEventListener('message', (e) => {
      if (e.data instanceof ArrayBuffer) {
        handleBpnFactoryBinary(e.data);
        return;
      }
      let msg;
      try { msg = JSON.parse(e.data); } catch (_) { return; }
      switch (msg.type) {
        case 'welcome':
          coop.playerId = msg.player_id || '';
          if (coopNameIn && !coopNameIn.value && msg.username) coopNameIn.value = msg.username;
          renderCoopRooms(msg.rooms || []);
          renderCoopView();
          break;
        case 'rooms_list':
          renderCoopRooms(msg.rooms || []);
          break;
        case 'room_state': {
          const prevPlayers = coop.room ? (coop.room.players || []).map((p) => p.id) : [];
          coop.room = msg.room || null;
          coop.active = !!(coop.room && (coop.room.status === 'playing' || coop.room.mode === 7));
          // Clean up avatars of departed teammates
          const curIds = new Set((coop.room ? coop.room.players : []).map((p) => p.id));
          Array.from(coop.peers.keys()).forEach((id) => { if (!curIds.has(id)) removePeerAvatar(id); });
          renderCoopView();
          if (coop.room) {
            coop.lastRoomCode = coop.room.code || coop.lastRoomCode;
            // Keep URL pinned to ?room=CODE so host refresh rejoins the same server room instead of creating a new one
            if (coop.room.code && window.history && window.history.replaceState) {
              try {
                const u = new URL(window.location.href);
                if (u.searchParams.get('room') !== coop.room.code || u.searchParams.has('create_coop') || u.searchParams.has('from_save')) {
                  u.searchParams.delete('create_coop');
                  u.searchParams.delete('from_save');
                  u.searchParams.set('room', coop.room.code);
                  window.history.replaceState(null, '', u.toString());
                }
              } catch (_) {}
            }
            flushPendingCoopEdits();
            if (coop.pendingSeedSnapshot && coop.room.code) {
              const seedSnap = coop.pendingSeedSnapshot;
              coop.pendingSeedSnapshot = null;
              const code = coop.room.code;
              const base = (coopServerIn ? coopServerIn.value : '').trim().replace(/\/+$/, '') || getCoopServerBase();
              setCoopMsg(`Uploading solo save into Co-Op Room ${code}…`);
              fetch(`${base}/api/factory/room/${encodeURIComponent(code)}/save`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(seedSnap),
              })
                .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
                .then((data) => {
                  if (typeof data.rev === 'number') coop.serverRev = Math.max(coop.serverRev, data.rev);
                  setCoopMsg(`💾 Co-Op Room ${code} seeded from your Solo Save (rev ${data.rev || 1}) — share code ${code}!`);
                  spawnFloatText(new THREE.Vector3(player.pos.x, 3.8, player.pos.z), `💾 CO-OP ${code} SEEDED FROM SAVE!`, '#34d399');
                  loadSavedServerRoomsList();
                })
                .catch((err) => {
                  setCoopMsg(`Room ${code} created, but seeding save failed: ${err && err.message ? err.message : 'network error'}`, true);
                });
            } else {
              setCoopMsg(`In Co-Op Room ${coop.room.code} (${coop.room.players.length}/8 builders) — share the code!`);
              if (prevPlayers.length === 0) {
                coopSend({ kind: 'snapshot_req' });
              }
            }
          }
          break;
        }
        case 'match_start':
          coop.room = msg.room || coop.room;
          coop.active = true;
          renderCoopView();
          if (coopBackdrop) coopBackdrop.classList.remove('open');
          flushPendingCoopEdits();
          coopSend({ kind: 'snapshot_req' });
          spawnFloatText(new THREE.Vector3(player.pos.x, 3.8, player.pos.z), '🤝 CO-OP FACTORY LIVE!', '#34d399');
          break;
        case 'left':
          coop.room = null;
          coop.active = false;
          clearAllPeers();
          renderCoopRooms(msg.rooms || []);
          renderCoopView();
          setCoopMsg('Left Co-Op room.');
          break;
        case 'error':
          setCoopMsg(msg.message || 'Lobby error', true);
          break;
        case 'sky_sync':
        case 'factory_sync':
          handleFactorySync(msg);
          break;
      }
    });
  }

  function updateCoopMultiplayer(dt) {
    if (!coop.room || !coop.connected) return;
    coop.poseTimer += dt;
    // 40 Hz (25ms) tiny 42-byte BPN1 binary move upload (Sky Strike pattern)
    if (coop.poseTimer >= 0.025) {
      const elapsed = Math.max(0.016, coop.poseTimer);
      const vx = coop.lastPx != null ? (player.pos.x - coop.lastPx) / elapsed : 0;
      const vz = coop.lastPz != null ? (player.pos.z - coop.lastPz) / elapsed : 0;
      coop.lastPx = player.pos.x;
      coop.lastPz = player.pos.z;
      coop.poseTimer = 0;
      const topCarry = player.stack.length > 0 ? player.stack[player.stack.length - 1].kind : '';
      const veh = (reclaim.loader && reclaim.loader.piloted) ? 'loader'
        : (reclaim.dozer && reclaim.dozer.piloted) ? 'dozer'
        : (typeof memWarehouse !== 'undefined' && memWarehouse.forklift && memWarehouse.forklift.piloted) ? 'forklift'
        : titan.piloted ? 'titan' : stacker.piloted ? 'stacker' : mech.piloted ? 'mech' : '';
      if (coop.ws && coop.ws.readyState === WebSocket.OPEN) {
        try {
          coop.ws.send(encodeBpnFactoryPose(
            player.pos.x, player.pos.z, vx, vz, player.rotY,
            state.curIslandId, player.stack.length, buildMode.active, veh, topCarry
          ));
        } catch (_) {}
      }
    }
    // Dead-reckoning + 22/s exponential interpolation + live limb walk animation + remote Loader/Dozer 3D vehicle sync!
    const now = performance.now();
    const alpha = 1 - Math.exp(-dt * 22);
    let loaderDriver = null;
    let dozerDriver = null;
    for (const p of coop.peers.values()) {
      if (now - p.lastSeen < 160) {
        p.targetPos.x += p.vx * dt;
        p.targetPos.z += p.vz * dt;
      }
      const prevX = p.pos.x, prevZ = p.pos.z;
      p.pos.lerp(p.targetPos, alpha);
      p.pos.y = getGroundHeight(p.pos.x, p.pos.z);
      let diff = ((p.targetRotY - p.rotY + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      p.rotY += diff * alpha;
      const drivingYardVeh = p.veh === 'loader' || p.veh === 'dozer';
      p.char.root.visible = !drivingYardVeh;
      p.char.root.position.copy(p.pos);
      p.char.root.rotation.y = p.rotY;
      if (!drivingYardVeh) {
        const stepDist = Math.hypot(p.pos.x - prevX, p.pos.z - prevZ);
        const isMoving = stepDist > 0.008 || Math.hypot(p.vx, p.vz) > 0.5;
        if (isMoving) p.walkCycle += dt * 14;
        animateRobot(p.char, isMoving, p.walkCycle, dt, 1.05, false);
      } else if (p.veh === 'loader') {
        loaderDriver = p;
      } else if (p.veh === 'dozer') {
        dozerDriver = p;
      }
      if (p.label) p.label.pos.set(p.pos.x, drivingYardVeh ? 4.4 : 3.0, p.pos.z);
      if (p.carryMesh) {
        p.carryMesh.visible = !drivingYardVeh;
        p.carryMesh.position.set(p.pos.x + Math.sin(p.rotY) * 0.7, 1.6, p.pos.z + Math.cos(p.rotY) * 0.7);
        p.carryMesh.rotation.y = p.rotY;
      }
    }
    if (reclaim.loader && !reclaim.loader.piloted) {
      if (loaderDriver) {
        reclaim.loader.remotePilotId = loaderDriver.id;
        reclaim.loader.remotePilotName = loaderDriver.name;
        reclaim.loader.pos.copy(loaderDriver.pos);
        reclaim.loader.rotY = loaderDriver.rotY;
        reclaim.loader.root.position.copy(loaderDriver.pos);
        reclaim.loader.root.rotation.y = loaderDriver.rotY;
      } else {
        reclaim.loader.remotePilotId = '';
        reclaim.loader.remotePilotName = '';
      }
    }
    if (reclaim.dozer && !reclaim.dozer.piloted) {
      if (dozerDriver) {
        reclaim.dozer.remotePilotId = dozerDriver.id;
        reclaim.dozer.remotePilotName = dozerDriver.name;
        reclaim.dozer.pos.copy(dozerDriver.pos);
        reclaim.dozer.rotY = dozerDriver.rotY;
        reclaim.dozer.root.position.copy(dozerDriver.pos);
        reclaim.dozer.root.rotation.y = dozerDriver.rotY;
      } else {
        reclaim.dozer.remotePilotId = '';
        reclaim.dozer.remotePilotName = '';
      }
    }
  }

  // Wire Co-Op Modal UI Controls
  if (coopServerIn) coopServerIn.value = getCoopServerBase();
  if (coopNameIn) {
    try { coopNameIn.value = localStorage.getItem(COOP_NAME_KEY) || ''; } catch (_) {}
  }
  if (btnCoop && coopBackdrop) {
    btnCoop.addEventListener('click', () => {
      coopBackdrop.classList.add('open');
      loadSavedServerRoomsList();
      if (!coop.connected) connectCoopLobby();
      else sendCoopRaw({ type: 'list_rooms' });
    });
  }
  if (btnCloseCoop && coopBackdrop) {
    btnCloseCoop.addEventListener('click', () => coopBackdrop.classList.remove('open'));
  }
  if (coopBackdrop) {
    coopBackdrop.addEventListener('click', (e) => { if (e.target === coopBackdrop) coopBackdrop.classList.remove('open'); });
  }
  if (btnCoopConnect) btnCoopConnect.addEventListener('click', () => connectCoopLobby());
  if (btnCoopRefresh) btnCoopRefresh.addEventListener('click', () => sendCoopRaw({ type: 'list_rooms' }));
  if (btnCoopCreate) {
    btnCoopCreate.addEventListener('click', () => {
      const nm = (coopNameIn && coopNameIn.value.trim()) || 'Builder';
      try { localStorage.setItem(COOP_NAME_KEY, nm); } catch (_) {}
      // Always reload cleanly into a fresh Co-Op room so solo or previous-room state can never bleed in
      window.location.href = `bit_factory.html?create_coop=1&name=${encodeURIComponent(nm)}`;
    });
  }
  if (btnCoopCreateSave) {
    btnCoopCreateSave.addEventListener('click', () => {
      const nm = (coopNameIn && coopNameIn.value.trim()) || 'Builder';
      try { localStorage.setItem(COOP_NAME_KEY, nm); } catch (_) {}
      window.location.href = `bit_factory.html?create_coop=1&from_save=1&name=${encodeURIComponent(nm)}`;
    });
  }
  if (btnCoopJoin) {
    btnCoopJoin.addEventListener('click', () => {
      const code = (coopJoinCodeIn && coopJoinCodeIn.value.trim().toUpperCase()) || '';
      if (!code) { setCoopMsg('Enter a 4-letter room code to join.', true); return; }
      const nm = (coopNameIn && coopNameIn.value.trim()) || 'Builder';
      try { localStorage.setItem(COOP_NAME_KEY, nm); } catch (_) {}
      // Always reload cleanly into the target Co-Op room hydrated strictly from the Go server
      window.location.href = `bit_factory.html?room=${encodeURIComponent(code)}&name=${encodeURIComponent(nm)}`;
    });
  }
  if (btnCoopStart) {
    btnCoopStart.addEventListener('click', () => {
      sendCoopRaw({ type: 'start' });
      if (coopBackdrop) coopBackdrop.classList.remove('open');
    });
  }
  
  async function saveServerRoomState() {
    const code = getActiveCoopRoomCode();
    if (!code) {
      setCoopMsg('Join or create a Co-Op room before saving to server.', true);
      return;
    }
    if (btnCoopSave) btnCoopSave.disabled = true;
    try {
      const base = (coopServerIn ? coopServerIn.value : '').trim().replace(/\/+$/, '') || getCoopServerBase();
      const snap = buildCoopSnapshot();
      const yb = buildYardBlocksPayload();
      snap.spoil = yb.spoil;
      snap.clogs = yb.clogs;
      const res = await fetch(`${base}/api/factory/room/${encodeURIComponent(code)}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(snap),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (typeof data.rev === 'number') coop.serverRev = Math.max(coop.serverRev, data.rev);
      saveCoopRoomState(true);
      setCoopMsg(`💾 Saved ${code} (rev ${data.rev || coop.serverRev}, ${data.tile_count || 0} tiles) to server!`);
      spawnFloatText(new THREE.Vector3(player.pos.x, 3.8, player.pos.z), `💾 SAVED ${code} (rev ${data.rev || coop.serverRev})`, '#38bdf8');
      loadSavedServerRoomsList();
    } catch (err) {
      setCoopMsg(`Save failed: ${err && err.message ? err.message : 'network error'}`, true);
    } finally {
      if (btnCoopSave) btnCoopSave.disabled = false;
    }
  }

  async function loadSavedServerRoomsList() {
    if (!coopSavedList) return;
    coopSavedList.replaceChildren();
    const loading = document.createElement('div');
    loading.className = 'coop-empty';
    loading.textContent = 'Loading saved server states…';
    coopSavedList.appendChild(loading);
    try {
      const base = (coopServerIn ? coopServerIn.value : '').trim().replace(/\/+$/, '') || getCoopServerBase();
      const res = await fetch(`${base}/api/factory/rooms`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const rooms = Array.isArray(data.rooms) ? data.rooms : [];
      coopSavedList.replaceChildren();
      if (rooms.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'coop-empty';
        empty.textContent = 'No saved server states yet.';
        coopSavedList.appendChild(empty);
        return;
      }
      rooms.forEach((r) => {
        const row = document.createElement('div');
        row.className = 'coop-list-item';
        const info = document.createElement('div');
        const b = document.createElement('strong');
        b.textContent = `${r.code}`;
        const meta = document.createElement('span');
        const ago = r.updated_at ? `${Math.max(1, Math.round((Date.now() / 1000 - r.updated_at) / 60))}m ago` : '';
        meta.textContent = ` · rev ${r.rev} · ${r.tile_count} tiles · $${Number(r.cash || 0).toLocaleString()}${ago ? ' · ' + ago : ''}`;
        info.append(b, meta);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hud-btn accent';
        btn.textContent = '▶ Host Co-Op';
        btn.addEventListener('click', () => {
          const nm = (coopNameIn && coopNameIn.value.trim()) || 'Builder';
          try { localStorage.setItem(COOP_NAME_KEY, nm); } catch (_) {}
          window.location.href = `bit_factory.html?room=${encodeURIComponent(r.code)}&name=${encodeURIComponent(nm)}`;
        });
        row.append(info, btn);
        coopSavedList.appendChild(row);
      });
    } catch (_) {
      coopSavedList.replaceChildren();
      const errEl = document.createElement('div');
      errEl.className = 'coop-empty';
      errEl.textContent = 'Could not load saved server states.';
      coopSavedList.appendChild(errEl);
    }
  }

  if (btnCoopSave) btnCoopSave.addEventListener('click', saveServerRoomState);
  if (btnCoopSavedRefresh) btnCoopSavedRefresh.addEventListener('click', loadSavedServerRoomsList);
  if (btnCoopLeave) btnCoopLeave.addEventListener('click', () => {
    coop.manualLeave = true;
    coop.lastRoomCode = '';
    coop.pendingEdits = [];
    sendCoopRaw({ type: 'leave' });
    setTimeout(() => { window.location.href = 'bit_factory.html'; }, 80);
  });
  if (btnCoopCopy) {
    btnCoopCopy.addEventListener('click', () => {
      if (coop.room && coop.room.code && navigator.clipboard) {
        navigator.clipboard.writeText(coop.room.code).then(() => setCoopMsg(`Copied room code: ${coop.room.code}`)).catch(() => {});
      }
    });
  }

  // Check Co-Op URL params FIRST: multiplayer always starts at fresh $0 shared progress (never loads or overwrites solo save!)
  try {
    const qp = new URLSearchParams(window.location.search);
    const joinRoomCode = (qp.get('room') || '').trim().toUpperCase();
    const createCoop = qp.get('create_coop') === '1';
    const fromSave = qp.get('from_save') === '1';
    const joinName = (qp.get('name') || '').trim();
    if (joinName && coopNameIn) {
      coopNameIn.value = joinName;
      localStorage.setItem(COOP_NAME_KEY, joinName);
    }
    if (joinRoomCode || createCoop) {
      coop.isCoopSession = true;
      if (joinRoomCode) {
        coop.pendingRoomCode = joinRoomCode;
        coop.lastRoomCode = joinRoomCode;
        coopRoomHydrated = true;
        // Single source of truth: hydrate Co-Op rooms directly from Go server (never stale browser localStorage!)
        const base = getCoopServerBase();
        fetch(`${base}/api/factory/room/${encodeURIComponent(joinRoomCode)}`, { credentials: 'same-origin' })
          .then((r) => (r.ok ? r.json() : null))
          .then((snap) => {
            if (snap && snap.authoritative) {
              if (typeof snap.rev === 'number') coop.serverRev = snap.rev;
              if (typeof snap.hash === 'string') coop.serverHash = snap.hash;
              applyCoopSnapshot(snap);
              setCoopMsg(`Synced ${joinRoomCode} from server (rev ${snap.rev || 1}).`);
            }
          })
          .catch(() => {});
      } else {
        coopRoomHydrated = true;
        if (createCoop && fromSave) {
          loadGameStateBPN1();
          const seedSnap = buildCoopSnapshot();
          coop.pendingSeedSnapshot = seedSnap;
        } else {
          // Fresh Multiplayer New Game: always start shared bank balance at $0 (never solo save!)
          state.cash = 0;
          state.totalEarned = 0;
          coop.isFreshNewGame = true;
        }
      }
      if (createCoop) coop.pendingCreateCoop = true;
      connectCoopLobby();
    }
  } catch (_) {}

  if (!coop.isCoopSession) {
    loadGameStateBPN1();
    loadSortingYardMap();
  }
  refreshDockLabels();
  refreshSkillPadLabels();
  updateHUD();
  updateGoal();
  if (animId) cancelAnimationFrame(animId);
  lastTime = performance.now();

  /* =========================================================================
     LVL 10: MEMORY WAREHOUSE — 32 Bays × 16 Stories (512 Memory Addresses)
     Stand-up Electric Reach Forklift + Addressable Load/Unload Indicators
     ========================================================================= */
  const whIsland = ISLANDS[10];
  const WH_BAYS = 32;
  const WH_STORIES = 16;
  const WH_SLOTS = WH_BAYS * WH_STORIES; // 512 addresses: 0x000..0x1FF
  const WH_STORY_H = 1.48;
  const WH_BASE_Y = 0.85;
  const WH_BAY_SPACING = 6.0;
  const WH_AISLE_Z = whIsland.cz; // 132
  const WH_NORTH_Z = whIsland.cz - 16.5; // Bays 00..15 facing South (+Z)
  const WH_SOUTH_Z = whIsland.cz + 16.5; // Bays 16..31 facing North (-Z)
  const WH_START_X = -45.0;
  const WH_RECV_POS = new THREE.Vector3(-52.0, 0, WH_AISLE_Z);
  const WH_SHIP_POS = new THREE.Vector3(52.0, 0, WH_AISLE_Z);

  const whBridge = { open: false, opening: false, planks: [], walkRect: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };

  function whFmtAddr(bay, story) {
    const addr = ((bay & 0x1F) << 4) | (story & 0x0F);
    return `0x${addr.toString(16).toUpperCase().padStart(3, '0')}`;
  }

  function whSlotPos(bay, story) {
    const isSouth = bay >= 16;
    const col = isSouth ? (bay - 16) : bay;
    const x = WH_START_X + col * WH_BAY_SPACING;
    const z = isSouth ? WH_SOUTH_Z : WH_NORTH_Z;
    const y = WH_BASE_Y + story * WH_STORY_H;
    return { x, y, z, faceDir: isSouth ? -1 : 1 };
  }

  const wh = {
    slots: new Uint8Array(WH_SLOTS), // 0=empty, 1=loaded(green), 2=needs_load(amber), 3=needs_unload(cyan)
    bayIndicators: [],
    activeJobs: [], // array of { bay, story, kind: 'load'|'unload', addr }
    currentJob: null,
    jobsDone: 0,
    carrying: null,
    slotMesh: null,
    beaconPulse: 0,
    forklift: null,
    hudEl: null,
    hudEls: null,
    jobLabel: null,
    recvStack: null,
    shipPad: null,
    targetBeacon: null,
    ejectCooldown: 0,
    liftBtnDir: 0,
  };

  function buildWarehouseRackAndDocks() {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.4, metalness: 0.5, emissive: 0x0369a1, emissiveIntensity: 0.25 });
    const totalH = WH_BASE_Y + WH_STORIES * WH_STORY_H + 0.8;

    const postGeo = new THREE.BoxGeometry(0.32, totalH, 0.32);
    const postMesh = new THREE.InstancedMesh(postGeo, frameMat, 17 * 4);
    const dummy = new THREE.Object3D();
    let pi = 0;
    for (const rowZ of [WH_NORTH_Z, WH_SOUTH_Z]) {
      for (let i = 0; i <= 16; i++) {
        const px = WH_START_X - WH_BAY_SPACING * 0.5 + i * WH_BAY_SPACING;
        for (const dz of [-1.85, 1.85]) {
          dummy.position.set(px, totalH * 0.5, rowZ + dz);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          postMesh.setMatrixAt(pi++, dummy.matrix);
        }
      }
    }
    postMesh.instanceMatrix.needsUpdate = true;
    scene.add(postMesh);

    const rowLen = 16 * WH_BAY_SPACING;
    const beamGeo = new THREE.BoxGeometry(rowLen, 0.14, 0.18);
    const beamMesh = new THREE.InstancedMesh(beamGeo, railMat, WH_STORIES * 4);
    let bi = 0;
    for (const rowZ of [WH_NORTH_Z, WH_SOUTH_Z]) {
      for (let s = 0; s < WH_STORIES; s++) {
        const by = WH_BASE_Y + s * WH_STORY_H - 0.5;
        for (const dz of [-1.85, 1.85]) {
          dummy.position.set(WH_START_X + 7.5 * WH_BAY_SPACING, by, rowZ + dz);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          beamMesh.setMatrixAt(bi++, dummy.matrix);
        }
      }
    }
    beamMesh.instanceMatrix.needsUpdate = true;
    scene.add(beamMesh);

    const slotGeo = new THREE.BoxGeometry(3.5, 0.88, 2.7);
    const slotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.18 });
    wh.slotMesh = new THREE.InstancedMesh(slotGeo, slotMat, WH_SLOTS);
    wh.slotMesh.instanceMatrix.needsUpdate = true;
    scene.add(wh.slotMesh);

    const stripGeo = new THREE.BoxGeometry(0.28, totalH, 0.22);
    for (let b = 0; b < WH_BAYS; b++) {
      const sp = whSlotPos(b, 0);
      const smat = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x000000, emissiveIntensity: 0.9, roughness: 0.2 });
      const strip = new THREE.Mesh(stripGeo, smat);
      strip.position.set(sp.x - 2.45, totalH * 0.5, sp.z + sp.faceDir * 2.05);
      scene.add(strip);
      wh.bayIndicators.push(strip);
    }

    const tBeaconGeo = new THREE.BoxGeometry(4.2, 1.28, 3.25);
    const tBeaconMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true, transparent: true, opacity: 0.95 });
    wh.targetBeacon = new THREE.Mesh(tBeaconGeo, tBeaconMat);
    wh.targetBeacon.visible = false;
    scene.add(wh.targetBeacon);

    const recvGeo = new THREE.CylinderGeometry(3.1, 3.4, 0.25, 24);
    const recvPad = new THREE.Mesh(recvGeo, new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.45 }));
    recvPad.position.set(WH_RECV_POS.x, 0.14, WH_RECV_POS.z);
    scene.add(recvPad);
    createWorldLabel(new THREE.Vector3(WH_RECV_POS.x, 3.2, WH_RECV_POS.z), 'RECEIVING DOCK', 'Drive here & [SPACE] Load Pallet', '', '#facc15');

    wh.recvStack = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.1, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.5, roughness: 0.3 })
    );
    wh.recvStack.position.set(WH_RECV_POS.x, 0.85, WH_RECV_POS.z);
    scene.add(wh.recvStack);

    const shipPad = new THREE.Mesh(recvGeo, new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.45 }));
    shipPad.position.set(WH_SHIP_POS.x, 0.14, WH_SHIP_POS.z);
    scene.add(shipPad);
    wh.shipPad = shipPad;
    createWorldLabel(new THREE.Vector3(WH_SHIP_POS.x, 3.2, WH_SHIP_POS.z), 'SHIPPING DOCK', '[SPACE] Drop Unloaded Pallet', '', '#34d399');

    const laneMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32 });
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(98, 0.35), laneMat);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.04, WH_AISLE_Z);
    scene.add(lane);
  }

  function buildElectricForklift() {
    const root = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.65 });
    const elecMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.8 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 2.1), bodyMat);
    base.position.set(-0.35, 0.68, 0);
    root.add(base);

    for (const sz of [-1.07, 1.07]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.06), elecMat);
      strip.position.set(-0.35, 0.68, sz);
      root.add(strip);
    }

    const floorPlate = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.16, 1.85), darkMat);
    floorPlate.position.set(-1.15, 0.35, 0);
    root.add(floorPlate);
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 1.4), darkMat);
    consoleBox.position.set(-0.22, 1.38, 0);
    root.add(consoleBox);

    for (const px of [-1.62, -0.15]) {
      for (const pz of [-0.92, 0.92]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.85, 0.12), darkMat);
        post.position.set(px, 2.35, pz);
        root.add(post);
      }
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 2.02), darkMat);
    roof.position.set(-0.88, 3.78, 0);
    root.add(roof);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.32, 12),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.5 })
    );
    beacon.position.set(-0.88, 4.0, 0);
    root.add(beacon);

    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 16);
    wheelGeo.rotateX(Math.PI / 2);
    for (const [wx, wz] of [[-1.25, -1.0], [-1.25, 1.0], [0.75, -0.95], [0.75, 0.95]]) {
      const w = new THREE.Mesh(wheelGeo, darkMat);
      w.position.set(wx, 0.38, wz);
      root.add(w);
    }

    const mastOuter = new THREE.Group();
    for (const mz of [-0.55, 0.55]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.2, 0.18), darkMat);
      rail.position.set(1.08, 2.8, mz);
      mastOuter.add(rail);
    }
    root.add(mastOuter);

    const mastInner = new THREE.Group();
    for (const mz of [-0.42, 0.42]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.14), steelMat);
      rail.position.set(1.12, 0.5, mz);
      mastInner.add(rail);
    }
    root.add(mastInner);

    const carriage = new THREE.Group();
    carriage.position.set(1.22, WH_BASE_Y, 0);
    const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 1.55), steelMat);
    backplate.position.set(0, 0.35, 0);
    carriage.add(backplate);
    for (const fz of [-0.46, 0.46]) {
      const fork = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.08, 0.18), steelMat);
      fork.position.set(1.08, -0.18, fz);
      carriage.add(fork);
    }
    const carryPallet = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.86, 1.65),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.55, roughness: 0.3 })
    );
    carryPallet.position.set(1.25, 0.3, 0);
    carryPallet.visible = false;
    carriage.add(carryPallet);
    root.add(carriage);

    const pos = new THREE.Vector3(-36.0, 0, WH_AISLE_Z);
    root.position.copy(pos);
    scene.add(root);

    const label = createWorldLabel(new THREE.Vector3(pos.x, 4.8, pos.z), '⚡ ELECTRIC FORKLIFT', 'Walk up to stand inside! [Q/Z] Mast · [SPACE] Load', '', '#38bdf8');
    wh.forklift = {
      root, pos, rotY: 0, speed: 0,
      piloted: false,
      liftY: WH_BASE_Y,
      mastInner, carriage, carryPallet, beacon, label,
    };
  }

  function buildWarehouseHUD() {
    const hud = document.createElement('div');
    hud.id = 'wh-hud';
    hud.className = 'wh-hud';
    hud.hidden = true;

    const jobPill = document.createElement('span');
    jobPill.className = 'wh-pill is-load';
    const jobLbl = document.createElement('strong');
    jobLbl.textContent = 'LOAD 0x000';
    jobPill.appendChild(jobLbl);

    const mastPill = document.createElement('span');
    mastPill.className = 'wh-pill';
    const mastLbl = document.createElement('strong');
    mastLbl.textContent = 'MAST L00';
    mastPill.appendChild(mastLbl);

    const progPill = document.createElement('span');
    progPill.className = 'wh-pill';
    const progLbl = document.createElement('strong');
    progLbl.textContent = '0 / 512';
    progPill.appendChild(progLbl);

    const btnUp = document.createElement('button');
    btnUp.type = 'button';
    btnUp.className = 'wh-btn';
    btnUp.textContent = '▲ LIFT [Q]';
    btnUp.addEventListener('pointerdown', () => { wh.liftBtnDir = 1; });
    btnUp.addEventListener('pointerup', () => { wh.liftBtnDir = 0; });
    btnUp.addEventListener('pointerleave', () => { wh.liftBtnDir = 0; });

    const btnDn = document.createElement('button');
    btnDn.type = 'button';
    btnDn.className = 'wh-btn';
    btnDn.textContent = '▼ DROP [Z]';
    btnDn.addEventListener('pointerdown', () => { wh.liftBtnDir = -1; });
    btnDn.addEventListener('pointerup', () => { wh.liftBtnDir = 0; });
    btnDn.addEventListener('pointerleave', () => { wh.liftBtnDir = 0; });

    const btnAct = document.createElement('button');
    btnAct.type = 'button';
    btnAct.className = 'wh-btn is-action';
    btnAct.textContent = 'SPACE · LOAD';
    btnAct.addEventListener('click', triggerWarehouseAction);

    const btnExit = document.createElement('button');
    btnExit.type = 'button';
    btnExit.className = 'wh-btn is-exit';
    btnExit.textContent = 'E · EXIT';
    btnExit.addEventListener('click', ejectWarehouseForklift);

    hud.append(jobPill, mastPill, progPill, btnUp, btnDn, btnAct, btnExit);
    document.body.appendChild(hud);
    wh.hudEl = hud;
    wh.hudEls = { jobPill, jobLbl, mastLbl, progLbl, btnAct };
  }

  function whRefreshSlotsVisual() {
    if (!wh.slotMesh) return;
    const dummy = new THREE.Object3D();
    const cEmpty = new THREE.Color(0x1e293b);
    const cLoaded = new THREE.Color(0x10b981);
    const cLoadReq = new THREE.Color(0xfacc15);
    const cUnloadReq = new THREE.Color(0x38bdf8);

    const bayNeedsLoad = new Uint8Array(WH_BAYS);
    const bayNeedsUnload = new Uint8Array(WH_BAYS);
    let loadedCount = 0;

    for (let b = 0; b < WH_BAYS; b++) {
      for (let s = 0; s < WH_STORIES; s++) {
        const idx = b * WH_STORIES + s;
        const st = wh.slots[idx];
        const p = whSlotPos(b, s);
        dummy.position.set(p.x, p.y, p.z);
        if (st === 0) {
          dummy.scale.set(0.95, 0.14, 0.95);
          wh.slotMesh.setColorAt(idx, cEmpty);
        } else if (st === 1) {
          loadedCount++;
          dummy.scale.set(1, 1, 1);
          wh.slotMesh.setColorAt(idx, cLoaded);
        } else if (st === 2) {
          bayNeedsLoad[b] = 1;
          dummy.scale.set(0.92, 0.42, 0.92);
          wh.slotMesh.setColorAt(idx, cLoadReq);
        } else {
          bayNeedsUnload[b] = 1;
          loadedCount++;
          dummy.scale.set(1, 1, 1);
          wh.slotMesh.setColorAt(idx, cUnloadReq);
        }
        dummy.updateMatrix();
        wh.slotMesh.setMatrixAt(idx, dummy.matrix);
      }
    }
    wh.slotMesh.instanceMatrix.needsUpdate = true;
    if (wh.slotMesh.instanceColor) wh.slotMesh.instanceColor.needsUpdate = true;

    for (let b = 0; b < WH_BAYS; b++) {
      const strip = wh.bayIndicators[b];
      if (!strip) continue;
      if (wh.currentJob && wh.currentJob.bay === b) {
        strip.material.color.setHex(wh.currentJob.kind === 'load' ? 0xfacc15 : 0x38bdf8);
        strip.material.emissive.setHex(wh.currentJob.kind === 'load' ? 0xf59e0b : 0x0284c7);
        strip.material.emissiveIntensity = 1.65;
      } else if (bayNeedsLoad[b]) {
        strip.material.color.setHex(0xfacc15);
        strip.material.emissive.setHex(0xb45309);
        strip.material.emissiveIntensity = 0.85;
      } else if (bayNeedsUnload[b]) {
        strip.material.color.setHex(0x38bdf8);
        strip.material.emissive.setHex(0x0369a1);
        strip.material.emissiveIntensity = 0.85;
      } else {
        strip.material.color.setHex(0x0f172a);
        strip.material.emissive.setHex(0x064e3b);
        strip.material.emissiveIntensity = 0.25;
      }
    }

    if (wh.hudEls) {
      wh.hudEls.progLbl.textContent = `${loadedCount} / ${WH_SLOTS}`;
    }
  }

  function whPickNextJob() {
    if (wh.activeJobs.length === 0) {
      for (let i = 0; i < 12; i++) {
        const bay = Math.floor(Math.random() * WH_BAYS);
        const story = Math.floor(Math.random() * WH_STORIES);
        const idx = bay * WH_STORIES + story;
        if (wh.slots[idx] === 0) {
          wh.slots[idx] = 2;
          wh.activeJobs.push({ bay, story, kind: 'load', addr: whFmtAddr(bay, story) });
        } else if (wh.slots[idx] === 1) {
          wh.slots[idx] = 3;
          wh.activeJobs.push({ bay, story, kind: 'unload', addr: whFmtAddr(bay, story) });
        }
      }
    }
    wh.currentJob = wh.activeJobs[0] || null;
    if (wh.currentJob && wh.targetBeacon) {
      const p = whSlotPos(wh.currentJob.bay, wh.currentJob.story);
      wh.targetBeacon.position.set(p.x, p.y, p.z);
      wh.targetBeacon.material.color.setHex(wh.currentJob.kind === 'load' ? 0xfacc15 : 0x38bdf8);
      wh.targetBeacon.visible = true;
      if (wh.jobLabel) {
        wh.jobLabel.pos.set(p.x, p.y + 1.6, p.z + p.faceDir * 2.0);
        wh.jobLabel.tNode.textContent = `${wh.currentJob.kind === 'load' ? 'LOAD' : 'UNLOAD'} ${wh.currentJob.addr}`;
        wh.jobLabel.sNode.textContent = `Bay ${String(wh.currentJob.bay).padStart(2, '0')} · Story L${String(wh.currentJob.story).padStart(2, '0')}`;
      } else {
        wh.jobLabel = createWorldLabel(
          new THREE.Vector3(p.x, p.y + 1.6, p.z + p.faceDir * 2.0),
          `${wh.currentJob.kind === 'load' ? 'LOAD' : 'UNLOAD'} ${wh.currentJob.addr}`,
          `Bay ${String(wh.currentJob.bay).padStart(2, '0')} · Story L${String(wh.currentJob.story).padStart(2, '0')}`,
          '',
          wh.currentJob.kind === 'load' ? '#facc15' : '#38bdf8'
        );
      }
    }
    whRefreshSlotsVisual();
  }

  function ejectWarehouseForklift() {
    if (!wh.forklift || !wh.forklift.piloted) return;
    wh.forklift.piloted = false;
    wh.ejectCooldown = 1.6;
    player.pos.set(wh.forklift.pos.x - 2.6, 0, wh.forklift.pos.z);
    if (wh.hudEl) wh.hudEl.hidden = true;
    spawnFloatText(new THREE.Vector3(player.pos.x, 3.0, player.pos.z), 'EXITED FORKLIFT', '#94a3b8');
    updateHUD();
  }

  function triggerWarehouseAction() {
    const fl = wh.forklift;
    if (!fl || !fl.piloted) return;
    const job = wh.currentJob;
    if (!job) { whPickNextJob(); return; }
    const mastStory = Math.max(0, Math.min(WH_STORIES - 1, Math.round((fl.liftY - WH_BASE_Y) / WH_STORY_H)));

    if (job.kind === 'load') {
      if (!wh.carrying) {
        if (fl.pos.distanceTo(WH_RECV_POS) < 9.0) {
          wh.carrying = job;
          fl.carryPallet.visible = true;
          fl.carryPallet.material.color.setHex(0xfacc15);
          sfxUnlock();
          spawnFloatText(new THREE.Vector3(fl.pos.x, 4.2, fl.pos.z), `PICKED UP → ${job.addr} (B${String(job.bay).padStart(2, '0')} L${String(job.story).padStart(2, '0')})`, '#facc15');
        } else {
          sfxGateZero();
          spawnFloatText(new THREE.Vector3(fl.pos.x, 4.0, fl.pos.z), 'Drive to RECEIVING DOCK (West)!', '#f87171');
        }
        return;
      }
      const sp = whSlotPos(job.bay, job.story);
      const dx = Math.abs(fl.pos.x - sp.x);
      const dz = Math.abs(fl.pos.z - sp.z);
      if (dx < 4.5 && dz < 19.5 && Math.abs(mastStory - job.story) <= 1) {
        wh.slots[job.bay * WH_STORIES + job.story] = 1;
        wh.carrying = null;
        fl.carryPallet.visible = false;
        wh.activeJobs.shift();
        wh.jobsDone++;
        ISLANDS[10].contractProg = Math.min(16, wh.jobsDone);
        state.cash += 2600;
        state.totalEarned += 2600;
        sfxGateOk(fl.pos);
        spawnFloatText(new THREE.Vector3(sp.x, sp.y + 1.5, sp.z), `✓ STORED ${job.addr} +$2,600`, '#34d399');
        whPickNextJob();
        updateHUD();
      } else {
        sfxGateZero();
        spawnFloatText(new THREE.Vector3(fl.pos.x, 4.0, fl.pos.z), `Align Bay ${String(job.bay).padStart(2, '0')} & Mast L${String(job.story).padStart(2, '0')}!`, '#f87171');
      }
      return;
    }

    if (!wh.carrying) {
      const sp = whSlotPos(job.bay, job.story);
      const dx = Math.abs(fl.pos.x - sp.x);
      const dz = Math.abs(fl.pos.z - sp.z);
      if (dx < 4.5 && dz < 19.5 && Math.abs(mastStory - job.story) <= 1) {
        wh.slots[job.bay * WH_STORIES + job.story] = 0;
        wh.carrying = job;
        fl.carryPallet.visible = true;
        fl.carryPallet.material.color.setHex(0x38bdf8);
        sfxUnlock();
        spawnFloatText(new THREE.Vector3(fl.pos.x, 4.2, fl.pos.z), `PULLED ${job.addr} → SHIPPING DOCK (East)`, '#38bdf8');
        whRefreshSlotsVisual();
      } else {
        sfxGateZero();
        spawnFloatText(new THREE.Vector3(fl.pos.x, 4.0, fl.pos.z), `Pull Bay ${String(job.bay).padStart(2, '0')} · L${String(job.story).padStart(2, '0')}!`, '#f87171');
      }
    } else if (fl.pos.distanceTo(WH_SHIP_POS) < 9.0) {
      wh.carrying = null;
      fl.carryPallet.visible = false;
      wh.activeJobs.shift();
      wh.jobsDone++;
      ISLANDS[10].contractProg = Math.min(16, wh.jobsDone);
      state.cash += 3000;
      state.totalEarned += 3000;
      sfxGateOk(fl.pos);
      spawnFloatText(new THREE.Vector3(WH_SHIP_POS.x, 3.6, WH_SHIP_POS.z), `✓ SHIPPED ${job.addr} +$3,000`, '#34d399');
      whPickNextJob();
      updateHUD();
    } else {
      sfxGateZero();
      spawnFloatText(new THREE.Vector3(fl.pos.x, 4.0, fl.pos.z), 'Deliver to SHIPPING DOCK (East)!', '#f87171');
    }
  }

  function initMemoryWarehouse() {
    for (let i = 0; i < WH_SLOTS; i++) {
      if (Math.random() < 0.22) wh.slots[i] = 1;
    }
    buildWarehouseRackAndDocks();
    buildElectricForklift();
    buildWarehouseHUD();
    whPickNextJob();
  }


  // Cleanly hide all static 3D meshes & labels in removed Sorting Yard (ISLANDS[9]) and Memory Warehouse (ISLANDS[10])
  if (ISLANDS[9].disabled && ISLANDS[10].disabled) {
    scene.children.forEach((obj) => {
      if (obj && obj.position && obj.position.z > 18) obj.visible = false;
    });
    for (let i = worldLabels.length - 1; i >= 0; i--) {
      const wl = worldLabels[i];
      if (wl && wl.worldPos && wl.worldPos.z > 18) {
        if (wl.el) wl.el.remove();
        worldLabels.splice(i, 1);
      }
    }
  }

  function updateMemoryWarehouse(dt) {
    const fl = wh.forklift;
    if (!fl) return;
    wh.ejectCooldown = Math.max(0, wh.ejectCooldown - dt);
    wh.beaconPulse += dt * 4.5;

    if (wh.targetBeacon && wh.targetBeacon.visible) {
      const s = 1.0 + Math.sin(wh.beaconPulse) * 0.055;
      wh.targetBeacon.scale.set(s, s, s);
    }
    if (wh.recvStack) {
      wh.recvStack.rotation.y += dt * 0.6;
      wh.recvStack.visible = !wh.carrying && !!(wh.currentJob && wh.currentJob.kind === 'load');
    }
    fl.beacon.rotation.y += dt * 3.0;

    if (!fl.piloted && wh.ejectCooldown <= 0 && !mech.piloted && !titan.piloted && !stacker.piloted && !(reclaim.loader && reclaim.loader.piloted) && !(reclaim.dozer && reclaim.dozer.piloted)) {
      if (player.pos.distanceTo(fl.pos) < 3.0) {
        fl.piloted = true;
        sfxUnlock();
        spawnFloatText(new THREE.Vector3(fl.pos.x, 4.6, fl.pos.z), '⚡ STANDING IN ELECTRIC FORKLIFT!', '#38bdf8');
      }
    }

    if (fl.piloted) {
      let ix = 0, iz = 0;
      if (keys.KeyW || keys.ArrowUp) iz -= 1;
      if (keys.KeyS || keys.ArrowDown) iz += 1;
      if (keys.KeyA || keys.ArrowLeft) ix -= 1;
      if (keys.KeyD || keys.ArrowRight) ix += 1;
      if (ix !== 0 || iz !== 0) {
        const len = Math.hypot(ix, iz);
        ix /= len; iz /= len;
        const speed = 17.5;
        fl.pos.x = Math.max(-56, Math.min(56, fl.pos.x + ix * speed * dt));
        fl.pos.z = Math.max(WH_NORTH_Z + 4.0, Math.min(WH_SOUTH_Z - 4.0, fl.pos.z + iz * speed * dt));
        fl.rotY = Math.atan2(-iz, ix);
      }
      fl.root.position.copy(fl.pos);
      fl.root.rotation.y = fl.rotY;

      const backOffset = 1.15;
      player.pos.set(
        fl.pos.x - Math.cos(fl.rotY) * backOffset,
        0.42,
        fl.pos.z + Math.sin(fl.rotY) * backOffset
      );
      player.rotY = fl.rotY;

      let liftDir = wh.liftBtnDir;
      if (keys.KeyQ || keys.KeyR) liftDir = 1;
      if (keys.KeyZ || keys.KeyF) liftDir = -1;
      if (liftDir !== 0) {
        const maxLift = WH_BASE_Y + (WH_STORIES - 1) * WH_STORY_H;
        fl.liftY = Math.max(WH_BASE_Y, Math.min(maxLift, fl.liftY + liftDir * 11.5 * dt));
      }
      fl.carriage.position.y = fl.liftY;
      fl.mastInner.scale.y = Math.max(1.0, fl.liftY + 1.1);

      const mastStory = Math.max(0, Math.min(WH_STORIES - 1, Math.round((fl.liftY - WH_BASE_Y) / WH_STORY_H)));
      if (wh.hudEl) wh.hudEl.hidden = false;
      if (wh.hudEls) {
        wh.hudEls.mastLbl.textContent = `MAST L${String(mastStory).padStart(2, '0')}`;
        if (wh.currentJob) {
          const j = wh.currentJob;
          wh.hudEls.jobPill.className = `wh-pill ${j.kind === 'load' ? 'is-load' : 'is-unload'}`;
          wh.hudEls.jobLbl.textContent = `${j.kind === 'load' ? 'LOAD' : 'UNLOAD'} ${j.addr} (B${String(j.bay).padStart(2, '0')} L${String(j.story).padStart(2, '0')})`;
          wh.hudEls.btnAct.textContent = wh.carrying
            ? (j.kind === 'load' ? 'SPACE · STORE' : 'SPACE · SHIP')
            : (j.kind === 'load' ? 'SPACE · PICK UP' : 'SPACE · PULL');
        }
      }
      if (fl.label) {
        fl.label.pos.set(fl.pos.x, Math.max(5.0, fl.liftY + 2.5), fl.pos.z);
        fl.label.sNode.textContent = `Story L${String(mastStory).padStart(2, '0')} · [Q/Z] Lift · [SPACE] Act · [E] Exit`;
      }
    } else if (wh.hudEl && !wh.hudEl.hidden) {
      wh.hudEl.hidden = true;
    }
  }

  initMemoryWarehouse();

  animId = requestAnimationFrame(tick);
  /* =========================================================================
     PERSONAL PIGGY BANK, MACHINE UPGRADE TREE, OVERCLOCKING, MODS & MOLE OPS
     ========================================================================= */
  const PERSONAL_BANK_KEY = 'bit_factory_personal_bank_v1';
  const EQUIP_STORAGE_KEY = 'bit_factory_equip_v1';
  function getScopedKey(base) {
    if (coop && coop.isCoopSession) {
      const code = (coop.room && coop.room.code) || coop.pendingRoomCode || coop.lastRoomCode || '';
      return code ? `${base}_room_${code}` : `${base}_coop_pending`;
    }
    return base;
  }

  var personalBank = {
    piggy: 0,
    totalEarned: 0,
    sabotages: 0,
    repairs: 0,
    robot: { speed: 0, stack: 0, repair: 0, magnet: 0, stealth: 0 },
  };
  try {
    const rawPB = (coop && coop.isFreshNewGame) ? null : localStorage.getItem(getScopedKey(PERSONAL_BANK_KEY));
    if (rawPB) {
      const d = JSON.parse(rawPB);
      if (d && typeof d === 'object') {
        personalBank.piggy = Math.max(0, Number(d.piggy) || 0);
        personalBank.totalEarned = Math.max(0, Number(d.totalEarned) || 0);
        personalBank.sabotages = Math.max(0, Number(d.sabotages) || 0);
        personalBank.repairs = Math.max(0, Number(d.repairs) || 0);
        if (d.robot && typeof d.robot === 'object') {
          Object.keys(personalBank.robot).forEach((k) => {
            personalBank.robot[k] = Math.max(0, Math.min(10, Number(d.robot[k]) || 0));
          });
        }
      }
    }
  } catch (_) {}

  function savePersonalBank() {
    try { localStorage.setItem(getScopedKey(PERSONAL_BANK_KEY), JSON.stringify(personalBank)); } catch (_) {}
  }

  const piggyValEl = document.getElementById('piggy-val');
  const equipSharedCashEl = document.getElementById('equip-shared-cash');
  const equipPiggyCashEl = document.getElementById('equip-piggy-cash');

  function updatePersonalBankHUD() {
    if (piggyValEl) piggyValEl.textContent = Math.floor(personalBank.piggy).toLocaleString();
    if (equipSharedCashEl) equipSharedCashEl.textContent = `$${Math.floor(state.cash).toLocaleString()}`;
    if (equipPiggyCashEl) equipPiggyCashEl.textContent = `$${Math.floor(personalBank.piggy).toLocaleString()}`;
  }
  updatePersonalBankHUD();

  function addPersonalPiggy(amount, source = 'mole') {
    const v = Math.max(0, Math.round(Number(amount) || 0));
    if (v <= 0) return;
    personalBank.piggy += v;
    personalBank.totalEarned += v;
    if (source === 'mole') personalBank.sabotages += 1;
    else if (source === 'repair') personalBank.repairs += 1;
    savePersonalBank();
    updatePersonalBankHUD();
  }

  // Machine Equipment Upgrade Tree, Overclocking & Hardware Mods
  var equipByMachine = {};
  try {
    const rawEq = (coop && coop.isFreshNewGame) ? null : localStorage.getItem(getScopedKey(EQUIP_STORAGE_KEY));
    if (rawEq) {
      const parsed = JSON.parse(rawEq);
      if (parsed && typeof parsed === 'object') Object.assign(equipByMachine, parsed);
    }
  } catch (_) {}

  function saveEquipState() {
    try { localStorage.setItem(getScopedKey(EQUIP_STORAGE_KEY), JSON.stringify(equipByMachine)); } catch (_) {}
  }

  function getMachineEquip(m) {
    const id = typeof m === 'string' ? m : (m && m.id);
    if (!id) return { speedLv: 0, capLv: 0, ocMode: 0, mods: { cooler: false, autoPurge: false, goldContacts: false, tamperProof: false } };
    if (!equipByMachine[id]) {
      equipByMachine[id] = { speedLv: 0, capLv: 0, ocMode: 0, mods: { cooler: false, autoPurge: false, goldContacts: false, tamperProof: false } };
    }
    const e = equipByMachine[id];
    if (!e.mods) e.mods = { cooler: false, autoPurge: false, goldContacts: false, tamperProof: false };
    return e;
  }

  const OC_MODES = [
    { label: '1.0× Safe',     mult: 1.0, risk: '0% heat' },
    { label: '1.5× Turbo',    mult: 1.5, risk: 'Low heat' },
    { label: '2.0× Extreme',  mult: 2.0, risk: 'Med heat' },
    { label: '3.0× Meltdown', mult: 3.0, risk: 'High heat!' },
  ];
  const SPEED_TREE_NAMES = ['Stock Motor', 'Dual Feeder (+30%)', 'Turbo Actuator (+60%)', 'Hyper-Pipeline (+90%)'];
  const CAP_TREE_NAMES   = ['Stock Tray', 'Extended Tray (+6 cap)', 'Anti-Clog Vibrator (+12 cap)', 'Auto-Clear Valve (+18 cap)'];
  const MOD_DEFS = [
    { key: 'cooler',       name: '❄️ Liquid N2 Cooler',     cost: 650,  desc: 'Cuts overclock overheat risk by 75%.' },
    { key: 'autoPurge',    name: '🧲 Auto-Purge Filter',    cost: 800,  desc: 'Adds +8s extra buffer before output tray clogs.' },
    { key: 'goldContacts', name: '💎 Gold-Plated Contacts', cost: 1200, desc: '+8% shared cash value on every shipped block.' },
    { key: 'tamperProof',  name: '🛡️ Tamper-Proof Casing',  cost: 950,  desc: 'Blocks rival corporate Mole sabotage on this machine.' },
  ];
  const ROBOT_UPGRADES = [
    { key: 'speed',   name: '🚀 Servo Boots',   base: 400, desc: '+10% personal movement speed per level.' },
    { key: 'stack',   name: '📦 Mag-Spine',     base: 500, desc: '+2 personal carry stack slots per level.' },
    { key: 'repair',  name: '🔧 Master Wrench', base: 350, desc: '+35% faster malfunction & sabotage repair speed.' },
    { key: 'magnet',  name: '🧲 Vacuum Coil',   base: 450, desc: '+0.35m wider personal pickup & deposit reach.' },
    { key: 'stealth', name: '🕵️ Ghost Cloak',   base: 600, desc: '+25% bigger personal Mole sabotage payouts.' },
  ];

  function getMachineSpeedMult(m) {
    const eq = getMachineEquip(m);
    const oc = OC_MODES[eq.ocMode] ? OC_MODES[eq.ocMode].mult : 1.0;
    const slopMult = (typeof getSlopBonuses === 'function') ? getSlopBonuses().speedMult : 1.0;
    return (1 + eq.speedLv * 0.30) * oc * slopMult;
  }
  function getMachineMaxOut(m) {
    const eq = getMachineEquip(m);
    return (m.maxOut || 16) + eq.capLv * 6;
  }
  function getMachineClogTime(m) {
    const eq = getMachineEquip(m);
    const slopResist = (typeof getSlopBonuses === 'function') ? getSlopBonuses().faultResist : 1.0;
    return (4.0 * (1 + eq.capLv * 0.45) + (eq.mods.autoPurge ? 8.0 : 0)) * slopResist;
  }
  function getGoldContactsBonus() {
    let n = 0;
    if (!equipByMachine) return 0;
    Object.values(equipByMachine).forEach((e) => { if (e && e.mods && e.mods.goldContacts) n += 1; });
    return Math.min(1.6, n * 0.08);
  }

  // Among Us–style Rival Corporate Mole System
  const RIVAL_CORPS = ['NullCorp', 'BitBuster Inc.', 'GlitchWorks', 'Silicon Syndicate', 'ByteBandits'];
  var mole = {
    contract: null, // { corp, machineId, machineName, islandName, payout }
    offerTimer: 18,
    nearTarget: null,
  };

  const moleBannerEl = document.getElementById('mole-banner');
  const moleBannerTextEl = document.getElementById('mole-banner-text');
  const btnMoleBannerOpen = document.getElementById('btn-mole-banner-open');
  const btnMoleSabotage = document.getElementById('btn-mole-sabotage');

  function getMoleUnlockStatus() {
    const reqLevels = 4;
    const reqMachines = 6;
    const unlockedLevels = ISLANDS.filter((isl) => isl.id !== 9 && isl.id !== 10 && isl.unlocked).length;
    const builtMachines = machines.filter((m) =>
      m.unlocked && ISLANDS[m.islandId] && ISLANDS[m.islandId].unlocked && m.type !== 'catapult' && m.type !== 'loop'
    ).length;
    return {
      unlocked: unlockedLevels >= reqLevels && builtMachines >= reqMachines,
      unlockedLevels,
      reqLevels,
      builtMachines,
      reqMachines,
    };
  }

  function rollMoleContract(forceNotify = true) {
    const status = getMoleUnlockStatus();
    if (!status.unlocked) {
      mole.contract = null;
      if (moleBannerEl) moleBannerEl.hidden = true;
      if (btnMoleSabotage) btnMoleSabotage.hidden = true;
      return null;
    }
    const candidates = machines.filter((m) =>
      m.unlocked && ISLANDS[m.islandId] && ISLANDS[m.islandId].unlocked && m.type !== 'catapult' && m.type !== 'loop' && !m.malfunction
    );
    if (candidates.length === 0) {
      mole.contract = null;
      if (moleBannerEl) moleBannerEl.hidden = true;
      return null;
    }
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    const isl = ISLANDS[pick.islandId];
    const corp = RIVAL_CORPS[Math.floor(Math.random() * RIVAL_CORPS.length)];
    const basePay = 650 + (pick.islandId + 1) * 480;
    const stealthMult = 1 + personalBank.robot.stealth * 0.25;
    const payout = Math.round(basePay * stealthMult);
    const mName = (pick.label && pick.label.tNode && pick.label.tNode.textContent) || pick.id.toUpperCase();
    mole.contract = {
      corp,
      machineId: pick.id,
      machineName: mName,
      islandId: pick.islandId,
      islandName: isl ? `${isl.badge} ${isl.name}` : 'FACTORY',
      payout,
    };
    if (moleBannerEl && moleBannerTextEl) {
      moleBannerTextEl.textContent = `🕵️ ${corp} Offer: Sabotage ${mName} (${mole.contract.islandName}) → 🐷 $${payout.toLocaleString()}`;
      moleBannerEl.hidden = false;
    }
    if (forceNotify) {
      spawnFloatText(new THREE.Vector3(player.pos.x, (player.pos.y || 0) + 3.3, player.pos.z), `🕵️ COVERT BOUNTY: ${corp} offers 🐷 $${payout.toLocaleString()}!`, '#fb7185');
    }
    return mole.contract;
  }

  function executeMoleSabotage() {
    if (!mole.contract) return;
    const m = machines.find((x) => x.id === mole.contract.machineId);
    if (!m || !m.unlocked) { rollMoleContract(false); return; }
    if (dist2D(player.pos, m.pos) > 4.6) {
      spawnFloatText(new THREE.Vector3(player.pos.x, 2.5, player.pos.z), 'Move closer to target machine to sabotage!', '#fb7185');
      return;
    }
    const eq = getMachineEquip(m);
    if (eq.mods.tamperProof) {
      sfxGateZero(m.pos);
      spawnFloatText(new THREE.Vector3(m.pos.x, 3.0, m.pos.z), '🛡️ TAMPER-PROOF CASING BLOCKED SABOTAGE!', '#38bdf8');
      return;
    }
    const pay = mole.contract.payout;
    const corp = mole.contract.corp;
    m._localFaultLockUntil = performance.now() + 3500;
    setMachineMalfunction(m, true, 'sabotage');
    if (typeof setLocalMoleGuilt === 'function') setLocalMoleGuilt(true);
    addPersonalPiggy(pay, 'mole');
    sfxGateZero(m.pos);
    spawnFloatText(new THREE.Vector3(player.pos.x, (player.pos.y || 0) + 3.4, player.pos.z), `🕵️ SABOTAGED! ${corp} wired 🐷 +$${pay.toLocaleString()} to your Piggy Bank!`, '#f472b6');
    if (coop.room && coop.connected) {
      const pName = typeof getLocalPlayerKey === 'function' ? getLocalPlayerKey() : 'builder';
      coopSend({ kind: 'machine_sabotage', id: m.id, mtype: m.type, playerName: pName });
    }
    mole.contract = null;
    mole.offerTimer = 35;
    if (moleBannerEl) moleBannerEl.hidden = true;
    if (btnMoleSabotage) btnMoleSabotage.hidden = true;
    if (equipBackdrop && equipBackdrop.classList.contains('open')) renderEquipModal();
  }

  function updateMoleSystem(dt) {
    if (!getMoleUnlockStatus().unlocked) {
      if (mole.contract) mole.contract = null;
      if (moleBannerEl) moleBannerEl.hidden = true;
      if (btnMoleSabotage) btnMoleSabotage.hidden = true;
      return;
    }
    if (!mole.contract) {
      mole.offerTimer -= dt;
      if (mole.offerTimer <= 0) {
        mole.offerTimer = 45;
        rollMoleContract(true);
      }
      if (btnMoleSabotage) btnMoleSabotage.hidden = true;
      return;
    }
    const target = machines.find((x) => x.id === mole.contract.machineId);
    const targetIsl = target ? ISLANDS[target.islandId] : null;
    if (!target || !target.unlocked || !targetIsl || !targetIsl.unlocked || target.malfunction) {
      mole.contract = null;
      mole.offerTimer = 18;
      if (moleBannerEl) moleBannerEl.hidden = true;
      if (btnMoleSabotage) btnMoleSabotage.hidden = true;
      return;
    }
    const near = player && player.pos && dist2D(player.pos, target.pos) <= 4.4;
    if (btnMoleSabotage) {
      btnMoleSabotage.hidden = !near;
      if (near) {
        btnMoleSabotage.textContent = `🕵️ SABOTAGE ${mole.contract.machineName} [X] (+🐷 $${mole.contract.payout.toLocaleString()})`;
      }
    }
  }

  if (btnMoleSabotage) btnMoleSabotage.addEventListener('click', executeMoleSabotage);
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'x' || e.key === 'X') && !e.repeat && mole.contract && btnMoleSabotage && !btnMoleSabotage.hidden) {
      executeMoleSabotage();
    }
  });

  // Equipment, Personal Piggy Bank & Mole Ops Modal UI (100% CSP-compliant DOM creation)
  const equipBackdrop = document.getElementById('equip-backdrop');
  const btnEquip = document.getElementById('btn-equip');
  const btnPiggyBank = document.getElementById('btn-piggy-bank');
  const btnCloseEquip = document.getElementById('btn-close-equip');
  const tabEquipTree = document.getElementById('tab-equip-tree');
  const tabEquipRobot = document.getElementById('tab-equip-robot');
  const tabEquipMole = document.getElementById('tab-equip-mole');
  const panelEquipTree = document.getElementById('panel-equip-tree');
  const panelEquipRobot = document.getElementById('panel-equip-robot');
  const panelEquipMole = document.getElementById('panel-equip-mole');
  const equipMachineChips = document.getElementById('equip-machine-chips');
  const equipMachineDetail = document.getElementById('equip-machine-detail');
  const equipRobotHead = document.getElementById('equip-robot-head');
  const equipRobotList = document.getElementById('equip-robot-list');
  const equipMoleBody = document.getElementById('equip-mole-body');

  let activeEquipTab = 'tree';
  let selectedEquipMachineId = '';

  function setEquipTab(tab) {
    activeEquipTab = tab;
    if (tabEquipTree) tabEquipTree.classList.toggle('active', tab === 'tree');
    if (tabEquipRobot) tabEquipRobot.classList.toggle('active', tab === 'robot');
    if (tabEquipMole) tabEquipMole.classList.toggle('active', tab === 'mole');
    if (panelEquipTree) panelEquipTree.hidden = tab !== 'tree';
    if (panelEquipRobot) panelEquipRobot.hidden = tab !== 'robot';
    if (panelEquipMole) panelEquipMole.hidden = tab !== 'mole';
    renderEquipModal();
  }

  function renderEquipModal() {
    updatePersonalBankHUD();
    if (activeEquipTab === 'tree') renderEquipTreeTab();
    else if (activeEquipTab === 'robot') renderEquipRobotTab();
    else renderEquipMoleTab();
  }

  function renderEquipTreeTab() {
    if (!equipMachineChips || !equipMachineDetail) return;
    equipMachineChips.replaceChildren();
    equipMachineDetail.replaceChildren();
    const list = machines.filter((m) => m.unlocked && m.type !== 'catapult' && m.type !== 'loop');
    if (list.length === 0) {
      const box = document.createElement('div');
      box.className = 'equip-box';
      box.textContent = 'Unlock your first factory machine (like NOT Gate on LVL 1) to open its Upgrade Tree, Overclocking, and Hardware Mods!';
      equipMachineDetail.appendChild(box);
      return;
    }
    if (!list.some((m) => m.id === selectedEquipMachineId)) {
      const near = list.find((m) => m.islandId === state.curIslandId) || list[0];
      selectedEquipMachineId = near.id;
    }
    list.forEach((m) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'equip-chip' + (m.id === selectedEquipMachineId ? ' active' : '') + (m.malfunction ? ' is-err' : '');
      const title = (m.label && m.label.tNode && m.label.tNode.textContent) || m.id.toUpperCase();
      chip.textContent = `${m.malfunction ? '⚠ ' : ''}${title}`;
      chip.addEventListener('click', () => {
        selectedEquipMachineId = m.id;
        renderEquipTreeTab();
      });
      equipMachineChips.appendChild(chip);
    });

    const m = list.find((x) => x.id === selectedEquipMachineId) || list[0];
    const eq = getMachineEquip(m);
    const title = (m.label && m.label.tNode && m.label.tNode.textContent) || m.id.toUpperCase();
    const isl = ISLANDS[m.islandId];

    // 1. Live Status & Malfunction card
    const stBox = document.createElement('div');
    stBox.className = 'equip-box' + (m.malfunction ? ' is-err' : '');
    const stHead = document.createElement('div');
    stHead.className = 'equip-box-head';
    const stTitle = document.createElement('span');
    stTitle.textContent = `${title} · ${isl ? isl.badge + ' ' + isl.name : ''}`;
    const stBadge = document.createElement('span');
    stBadge.className = 'equip-stat-badge' + (m.malfunction ? ' err' : eq.ocMode >= 2 ? ' hot' : '');
    stBadge.textContent = m.malfunction
      ? (m.malfunctionReason === 'sabotage' ? '🕵️ SABOTAGED' : m.malfunctionReason === 'overheat' ? '🔥 OVERHEATED' : '⚠ CLOGGED')
      : `⚡ ${getMachineSpeedMult(m).toFixed(2)}× Speed · Cap ${getMachineMaxOut(m)}`;
    stHead.append(stTitle, stBadge);
    const stSub = document.createElement('div');
    stSub.className = 'equip-box-sub';
    stSub.textContent = m.malfunction
      ? (m.malfunctionReason === 'clog'
        ? 'Output tray is full! Walk over and pick up 4 blocks manually to unclog.'
        : 'Machine is down! Walk over and stand next to it for 2s to repair (earns +🐷 $250 Personal Tip).')
      : `Clog delay: ${getMachineClogTime(m).toFixed(1)}s · Overclock: ${OC_MODES[eq.ocMode].label}`;
    stBox.append(stHead, stSub);
    equipMachineDetail.appendChild(stBox);

    // 2. Two-Branch Upgrade Tree (Throughput + Buffer/Reliability)
    const treeRow = document.createElement('div');
    treeRow.className = 'equip-tree-row';

    const makeBranchCard = (name, curLv, namesArr, baseCost, field) => {
      const card = document.createElement('div');
      card.className = 'equip-box';
      const head = document.createElement('div');
      head.className = 'equip-box-head';
      const t = document.createElement('span');
      t.textContent = name;
      const b = document.createElement('span');
      b.className = 'equip-stat-badge';
      b.textContent = `Tier ${curLv}/3`;
      head.append(t, b);
      const sub = document.createElement('div');
      sub.className = 'equip-box-sub';
      sub.textContent = curLv < 3 ? `Current: ${namesArr[curLv]} → Next: ${namesArr[curLv + 1]}` : `MAXED: ${namesArr[3]}`;
      const act = document.createElement('div');
      act.className = 'equip-action-row';
      const cost = Math.round(baseCost * Math.pow(2.4, curLv) * levelN2Scale(m.islandId));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-btn accent';
      btn.disabled = curLv >= 3 || state.cash < cost;
      btn.textContent = curLv >= 3 ? '✓ MAXED' : `🔧 Assemble Upgrade ($${cost.toLocaleString()})`;
      btn.addEventListener('click', () => {
        if (eq[field] >= 3 || state.cash < cost) return;
        if (equipBackdrop) equipBackdrop.classList.remove('open');
        openLogicRepairModal(m, {
          isUpgrade: true,
          onComplete: () => {
            if (eq[field] >= 3 || state.cash < cost) return;
            state.cash -= cost;
            if (coop.room) coopSend({ kind: 'cash_delta', delta: -cost });
            eq[field] += 1;
            saveEquipState();
            updateHUD();
            sfxUnlock();
            spawnFloatText(new THREE.Vector3(m.pos.x, (m.pos.y || 0) + 3.0, m.pos.z), `⬆️ ${name} Tier ${eq[field]} ASSEMBLED!`, '#38bdf8');
          },
        });
      });
      act.appendChild(btn);
      card.append(head, sub, act);
      return card;
    };

    treeRow.append(
      makeBranchCard('🌳 Throughput Tree', eq.speedLv, SPEED_TREE_NAMES, 350, 'speedLv'),
      makeBranchCard('🌳 Buffer & Reliability', eq.capLv, CAP_TREE_NAMES, 300, 'capLv')
    );
    equipMachineDetail.appendChild(treeRow);

    // 3. Overclocking Controller
    const ocBox = document.createElement('div');
    ocBox.className = 'equip-box';
    const ocHead = document.createElement('div');
    ocHead.className = 'equip-box-head';
    ocHead.textContent = '⚡ Overclocking Voltage';
    const ocSub = document.createElement('div');
    ocSub.className = 'equip-box-sub';
    ocSub.textContent = 'Push speed up to 3.0×! Higher voltage adds thermal overheat malfunction risk unless cooled.';
    const ocRow = document.createElement('div');
    ocRow.className = 'equip-oc-row';
    OC_MODES.forEach((om, idx) => {
      const ob = document.createElement('button');
      ob.type = 'button';
      ob.className = 'equip-oc-btn' + (eq.ocMode === idx ? ' active' : '');
      ob.textContent = `${om.label} (${om.risk})`;
      ob.addEventListener('click', () => {
        eq.ocMode = idx;
        saveEquipState();
        sfxMuxClick();
        renderEquipTreeTab();
      });
      ocRow.appendChild(ob);
    });
    ocBox.append(ocHead, ocSub, ocRow);
    equipMachineDetail.appendChild(ocBox);

    // 4. Hardware Modifications
    const modBox = document.createElement('div');
    modBox.className = 'equip-box';
    const modHead = document.createElement('div');
    modHead.className = 'equip-box-head';
    modHead.textContent = '🔩 Hardware Modifications (Shared Bank)';
    const modGrid = document.createElement('div');
    modGrid.className = 'equip-grid';
    MOD_DEFS.forEach((md) => {
      const owned = !!eq.mods[md.key];
      const cost = Math.round(md.cost * (1 + m.islandId * 0.3));
      const mc = document.createElement('div');
      mc.className = 'equip-box';
      const mh = document.createElement('div');
      mh.className = 'equip-box-head';
      mh.textContent = md.name;
      const ms = document.createElement('div');
      ms.className = 'equip-box-sub';
      ms.textContent = md.desc;
      const ma = document.createElement('div');
      ma.className = 'equip-action-row';
      const mb = document.createElement('button');
      mb.type = 'button';
      mb.className = 'hud-btn ' + (owned ? '' : 'shop-btn');
      mb.disabled = owned || state.cash < cost;
      mb.textContent = owned ? '✓ Installed' : `Install ($${cost.toLocaleString()})`;
      mb.addEventListener('click', () => {
        if (eq.mods[md.key] || state.cash < cost) return;
        state.cash -= cost;
        eq.mods[md.key] = true;
        saveEquipState();
        updateHUD();
        sfxUnlock();
        renderEquipTreeTab();
      });
      ma.appendChild(mb);
      mc.append(mh, ms, ma);
      modGrid.appendChild(mc);
    });
    modBox.append(modHead, modGrid);
    equipMachineDetail.appendChild(modBox);
  }

  function renderEquipRobotTab() {
    if (!equipRobotHead || !equipRobotList) return;
    const totalLv = 1 + Object.values(personalBank.robot).reduce((a, b) => a + b, 0);
    equipRobotHead.textContent = `🤖 YOUR ROBOT: LEVEL ${totalLv} · Personal Piggy Bank: 🐷 $${Math.floor(personalBank.piggy).toLocaleString()} (Separate from Shared Factory Bank — stays with you across Solo & Co-Op!)`;
    equipRobotList.replaceChildren();
    ROBOT_UPGRADES.forEach((ru) => {
      const lv = personalBank.robot[ru.key] || 0;
      const cost = Math.round(ru.base * Math.pow(1.65, lv));
      const card = document.createElement('div');
      card.className = 'equip-box';
      const head = document.createElement('div');
      head.className = 'equip-box-head';
      const nm = document.createElement('span');
      nm.textContent = ru.name;
      const bd = document.createElement('span');
      bd.className = 'equip-stat-badge';
      bd.textContent = `Lv ${lv}/10`;
      head.append(nm, bd);
      const sub = document.createElement('div');
      sub.className = 'equip-box-sub';
      sub.textContent = ru.desc;
      const act = document.createElement('div');
      act.className = 'equip-action-row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-btn accent';
      btn.disabled = lv >= 10 || personalBank.piggy < cost;
      btn.textContent = lv >= 10 ? '✓ MAXED' : `Level Up (🐷 $${cost.toLocaleString()})`;
      btn.addEventListener('click', () => {
        if (lv >= 10 || personalBank.piggy < cost) return;
        personalBank.piggy -= cost;
        personalBank.robot[ru.key] = lv + 1;
        savePersonalBank();
        updatePersonalBankHUD();
        updateHUD();
        sfxUnlock();
        if (typeof triggerClicheLevelUp === 'function') triggerClicheLevelUp(ru.name, lv + 1);
        renderEquipRobotTab();
      });
      act.appendChild(btn);
      card.append(head, sub, act);
      equipRobotList.appendChild(card);
    });
  }

  function renderEquipMoleTab() {
    if (!equipMoleBody) return;
    equipMoleBody.replaceChildren();

    const intro = document.createElement('div');
    intro.className = 'equip-box';
    const ih = document.createElement('div');
    ih.className = 'equip-box-head';
    ih.textContent = '🕵️ Covert Corporate Mole Operations';
    const isub = document.createElement('div');
    isub.className = 'equip-box-sub';
    isub.textContent = 'Rival tech companies secretly pay YOU directly into your Personal Piggy Bank (🐷) to sabotage factory machines. Teammates see the machine go red on the Factory Map, but never know who did it!';
    intro.append(ih, isub);
    equipMoleBody.appendChild(intro);

    const moleStatus = getMoleUnlockStatus();
    const cBox = document.createElement('div');
    if (!moleStatus.unlocked) {
      cBox.className = 'equip-box';
      const ch = document.createElement('div');
      ch.className = 'equip-box-head';
      ch.textContent = '🔒 Mole Ops Locked — Factory Too Small to Sneak Around';
      const csub = document.createElement('div');
      csub.className = 'equip-box-sub';
      csub.textContent = `Rival corporations only hire moles once the factory is big enough to avoid instant suspicion. Progress: ${moleStatus.unlockedLevels}/${moleStatus.reqLevels} main levels unlocked · ${moleStatus.builtMachines}/${moleStatus.reqMachines} machines built.`;
      cBox.append(ch, csub);
      equipMoleBody.appendChild(cBox);
    } else {
      cBox.className = 'equip-box' + (mole.contract ? ' is-err' : '');
      const ch = document.createElement('div');
      ch.className = 'equip-box-head';
      ch.textContent = mole.contract ? `🎯 Active Bounty: ${mole.contract.corp}` : '📡 No Active Bounty';
      const csub = document.createElement('div');
      csub.className = 'equip-box-sub';
      csub.textContent = mole.contract
        ? `Target: ${mole.contract.machineName} (${mole.contract.islandName}) · Personal Payout: 🐷 $${mole.contract.payout.toLocaleString()}. Walk up to the machine and press [X] or click SABOTAGE!`
        : 'Click below to contact a rival corporation for a covert sabotage payout.';
      const cAct = document.createElement('div');
      cAct.className = 'equip-action-row';
      const rollBtn = document.createElement('button');
      rollBtn.type = 'button';
      rollBtn.className = 'hud-btn shop-btn';
      rollBtn.textContent = mole.contract ? '↻ New Target Contract' : '🕵️ Get Covert Contract';
      rollBtn.addEventListener('click', () => {
        rollMoleContract(true);
        renderEquipMoleTab();
      });
      cAct.appendChild(rollBtn);
      if (mole.contract) {
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'hud-btn accent';
        jumpBtn.textContent = `Jump to ${mole.contract.islandName}`;
        jumpBtn.addEventListener('click', () => {
          const isl = ISLANDS[mole.contract.islandId];
          if (isl && isl.unlocked) {
            player.pos.set(isl.cx, isl.y || 0, isl.cz);
            state.curIslandId = isl.id;
            updateHUD();
            updateGoal();
            if (equipBackdrop) equipBackdrop.classList.remove('open');
          }
        });
        cAct.appendChild(jumpBtn);
      }
      cBox.append(ch, csub, cAct);
      equipMoleBody.appendChild(cBox);
    }

    const statsBox = document.createElement('div');
    statsBox.className = 'equip-box';
    const sh = document.createElement('div');
    sh.className = 'equip-box-head';
    sh.textContent = '📊 Your Mole Dossier';
    const ssub = document.createElement('div');
    ssub.className = 'equip-box-sub';
    ssub.textContent = `Covert Sabotages: ${personalBank.sabotages} · Honest Repairs: ${personalBank.repairs} · Lifetime Personal Earnings: 🐷 $${Math.floor(personalBank.totalEarned).toLocaleString()}`;
    statsBox.append(sh, ssub);
    equipMoleBody.appendChild(statsBox);
  }

  if (btnEquip && equipBackdrop) {
    btnEquip.addEventListener('click', () => {
      equipBackdrop.classList.add('open');
      setEquipTab('tree');
    });
  }
  if (btnPiggyBank && equipBackdrop) {
    btnPiggyBank.addEventListener('click', () => {
      equipBackdrop.classList.add('open');
      setEquipTab('robot');
    });
  }
  if (btnMoleBannerOpen && equipBackdrop) {
    btnMoleBannerOpen.addEventListener('click', () => {
      equipBackdrop.classList.add('open');
      setEquipTab('mole');
    });
  }
  if (btnCloseEquip && equipBackdrop) {
    btnCloseEquip.addEventListener('click', () => equipBackdrop.classList.remove('open'));
  }
  if (equipBackdrop) {
    equipBackdrop.addEventListener('click', (e) => { if (e.target === equipBackdrop) equipBackdrop.classList.remove('open'); });
  }
  if (tabEquipTree) tabEquipTree.addEventListener('click', () => setEquipTab('tree'));
  if (tabEquipRobot) tabEquipRobot.addEventListener('click', () => setEquipTab('robot'));
  if (tabEquipMole) tabEquipMole.addEventListener('click', () => setEquipTab('mole'));
  updatePersonalBankHUD();

  // Legacy Elevated Sky-Deck Levels (11-65) removed — replaced by Agrarian Prehistoric Era (LVL 9-16)
    refreshDockLabels();

  /* =========================================================================
     CLICHÉ OVER-THE-TOP CHARACTER LEVEL-UPS (HALO, CAPE, PAULDRONS, AURA, CROWN)
     ========================================================================= */
  const CLICHE_TITLES = [
    'INTERN BOT', 'APPRENTICE COG', 'TURBO WRENCHLORD', 'NEON CYBER-KNIGHT',
    'HYPER-OVERCLOCKED WARLORD', 'SUPER SAIYAN SILICON', 'GALACTIC BYTE EMPEROR',
    'ASCENDED QUANTUM GOD-EMPEROR',
  ];
  const levelupBannerEl = document.getElementById('levelup-banner');
  const levelupTitleEl = document.getElementById('levelup-title');
  const levelupSubEl = document.getElementById('levelup-sub');
  let levelupHideTimer = null;

  const clicheGroup = new THREE.Group();
  player.char.root.add(clicheGroup);
  const goldGlowMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.2 });
  const plasmaCapeMat = new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xd946ef, emissiveIntensity: 0.8, side: THREE.DoubleSide, roughness: 0.3 });
  const auraRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75, side: THREE.DoubleSide });

  const clicheHalo = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.06, 8, 24), goldGlowMat);
  clicheHalo.rotation.x = Math.PI / 2;
  clicheHalo.position.set(0, 2.35, 0);
  clicheGroup.add(clicheHalo);

  const clicheCape = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.35), plasmaCapeMat);
  clicheCape.position.set(0, 1.05, -0.58);
  clicheCape.rotation.x = 0.28;
  clicheGroup.add(clicheCape);

  const clichePauldrons = new THREE.Group();
  [-0.68, 0.68].forEach((sx) => {
    const p = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.62, 6), goldGlowMat);
    p.position.set(sx, 1.55, 0);
    p.rotation.z = sx < 0 ? 0.55 : -0.55;
    clichePauldrons.add(p);
  });
  clicheGroup.add(clichePauldrons);

  const clicheAura = new THREE.Group();
  const aura1 = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.05, 8, 28), auraRingMat);
  const aura2 = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.04, 8, 28), goldGlowMat);
  aura1.position.y = 1.1; aura2.position.y = 1.1;
  clicheAura.add(aura1, aura2);
  clicheGroup.add(clicheAura);

  const clicheCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.34, 6), goldGlowMat);
  clicheCrown.position.set(0, 2.08, 0);
  clicheGroup.add(clicheCrown);

  const shockwaveRing = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 1.1, 32),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, side: THREE.DoubleSide })
  );
  shockwaveRing.rotation.x = -Math.PI / 2;
  shockwaveRing.visible = false;
  scene.add(shockwaveRing);
  let shockwaveT = 0;

  function getRobotTotalLevel() {
    if (!personalBank || !personalBank.robot) return 1;
    return 1 + Object.values(personalBank.robot).reduce((a, b) => a + b, 0);
  }

  function applyRobotClicheVisuals() {
    const lv = getRobotTotalLevel();
    clicheHalo.visible = lv >= 2;
    clicheCape.visible = lv >= 4;
    clichePauldrons.visible = lv >= 7;
    clicheAura.visible = lv >= 10;
    clicheCrown.visible = lv >= 14;
  }
  applyRobotClicheVisuals();

  function triggerClicheLevelUp(upgName, newUpgLv) {
    applyRobotClicheVisuals();
    const totalLv = getRobotTotalLevel();
    const titleIdx = Math.min(CLICHE_TITLES.length - 1, Math.floor((totalLv - 1) / 2));
    const clicheTitle = CLICHE_TITLES[titleIdx];
    if (levelupBannerEl && levelupTitleEl && levelupSubEl) {
      levelupTitleEl.textContent = `⚡ ULTRA LEVEL UP! LVL ${totalLv} ⚡`;
      levelupSubEl.textContent = `${clicheTitle} · ${upgName} LV ${newUpgLv}!`;
      levelupBannerEl.hidden = false;
      if (levelupHideTimer) clearTimeout(levelupHideTimer);
      levelupHideTimer = setTimeout(() => { levelupBannerEl.hidden = true; }, 2900);
    }
    shockwaveT = 0.001;
    shockwaveRing.visible = true;
    shockwaveRing.position.set(player.pos.x, (player.pos.y || 0) + 0.15, player.pos.z);
    sfxUnlock();
    setTimeout(() => sfxGateOk(player.pos), 140);
    spawnFloatText(new THREE.Vector3(player.pos.x, (player.pos.y || 0) + 3.6, player.pos.z), `★ ${clicheTitle} (LVL ${totalLv}) ★`, '#fde047');
  }

  /* =========================================================================
     AMONG US EMERGENCY MEETING + DRONE PENAL LABOR PUNISHMENT
     ========================================================================= */
  var dronePenalty = {
    active: false,
    debt: 0,
    carrying: false,
    trips: 0,
    minTrips: 4,
    minTimeLeft: 0,
    t: 0.5,
    posA: new THREE.Vector3(0, 0, 0),
    posB: new THREE.Vector3(0, 0, 0),
    droneGroup: null,
    crateMesh: null,
    railLine: null,
    padA: null,
    padB: null,
  };
  const dronePenaltyBarEl = document.getElementById('drone-penalty-bar');
  const dronePenaltyTextEl = document.getElementById('drone-penalty-text');
  const btnDronePay = document.getElementById('btn-drone-pay');

  function ensureDronePenaltyMeshes() {
    if (!dronePenalty.droneGroup) {
      const dg = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.45, 1.4),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.55, roughness: 0.35 })
      );
      dg.add(body);
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.58, 0.75),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.65, roughness: 0.3 })
      );
      crate.position.set(0, -0.58, 0);
      crate.visible = false;
      dg.add(crate);
      dronePenalty.crateMesh = crate;
      const rotorMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      dg.userData.rotors = [];
      [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]].forEach(([rx, rz]) => {
        const rot = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.14), rotorMat);
        rot.position.set(rx, 0.32, rz);
        dg.add(rot);
        dg.userData.rotors.push(rot);
      });
      dg.visible = false;
      scene.add(dg);
      dronePenalty.droneGroup = dg;
    }
    if (!dronePenalty.railLine) {
      const rMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.75 });
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.38), rMat);
      rail.visible = false;
      scene.add(rail);
      dronePenalty.railLine = rail;
    }
    if (!dronePenalty.padA) {
      const mkBeacon = (hex) => {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.95, 1.4, 24),
          new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.visible = false;
        scene.add(ring);
        return ring;
      };
      dronePenalty.padA = mkBeacon(0xf97316); // Orange LOAD station
      dronePenalty.padB = mkBeacon(0x38bdf8); // Cyan UNLOAD station
    }
  }

  function updateDronePenaltyHUD() {
    if (!dronePenaltyBarEl || !dronePenaltyTextEl) return;
    dronePenaltyBarEl.hidden = !dronePenalty.active;
    if (dronePenalty.active) {
      const sec = Math.ceil(dronePenalty.minTimeLeft || 0);
      const stepTxt = dronePenalty.carrying
        ? '📦 CARRYING CRATE → Fly to CYAN UNLOAD pad!'
        : '⛓️ EMPTY → Fly to ORANGE LOAD pad!';
      const timerTag = sec > 0 ? ` · ⏳ ${sec}s min` : '';
      dronePenaltyTextEl.textContent = `DRONE DUTY (${dronePenalty.trips}/${dronePenalty.minTrips} cycles${timerTag} · $${dronePenalty.debt.toLocaleString()} debt) · ${stepTxt}`;
      if (btnDronePay) {
        if (sec > 0) {
          btnDronePay.textContent = `⏳ Locked (${sec}s)`;
          btnDronePay.disabled = true;
        } else {
          btnDronePay.textContent = `💸 Pay Fine (🐷 $${dronePenalty.debt.toLocaleString()})`;
          btnDronePay.disabled = personalBank.piggy < dronePenalty.debt;
        }
      }
    }
  }

  function stepDronePenaltyShuttle() {
    if (!dronePenalty.active) return;
    if (!dronePenalty.carrying && dronePenalty.t <= 0.08) {
      dronePenalty.carrying = true;
      if (dronePenalty.crateMesh) dronePenalty.crateMesh.visible = true;
      sfxPick();
      spawnFloatText(new THREE.Vector3(player.pos.x, player.pos.y + 1.8, player.pos.z), '📦 LOADED! Shuttle to CYAN UNLOAD pad!', '#facc15');
      updateDronePenaltyHUD();
    } else if (dronePenalty.carrying && dronePenalty.t >= 0.92) {
      dronePenalty.carrying = false;
      dronePenalty.trips += 1;
      if (dronePenalty.crateMesh) dronePenalty.crateMesh.visible = false;
      state.cash += 150;
      updateHUD();
      sfxCoin(3);
      spawnFloatText(new THREE.Vector3(player.pos.x, player.pos.y + 1.8, player.pos.z), '✓ UNLOADED! -$300 Debt (+$150 Shared Bank)', '#34d399');
      creditDronePenaltyWork(300);
    }
  }

  const DRONE_PENALTY_STORAGE_KEY = 'bit_factory_drone_penalty_v1';
  const MOLE_GUILT_STORAGE_KEY = 'bit_factory_mole_guilt_v1';
  let lastDroneServerSyncMs = 0;

  function getLocalPlayerKey() {
    return ((coopNameIn && coopNameIn.value) || 'builder').trim().toLowerCase() || 'builder';
  }

  function setLocalMoleGuilt(isGuilty) {
    mole.guiltySinceMeeting = !!isGuilty;
    try {
      if (mole.guiltySinceMeeting) localStorage.setItem(MOLE_GUILT_STORAGE_KEY, '1');
      else localStorage.removeItem(MOLE_GUILT_STORAGE_KEY);
    } catch (_) {}
  }

  try {
    mole.guiltySinceMeeting = localStorage.getItem(MOLE_GUILT_STORAGE_KEY) === '1';
  } catch (_) {
    mole.guiltySinceMeeting = false;
  }

  function saveDronePenalty(forceServer = false) {
    const payload = dronePenalty.active
      ? {
          active: true,
          debt: Math.max(0, Math.round(dronePenalty.debt || 0)),
          trips: dronePenalty.trips | 0,
          minTrips: dronePenalty.minTrips || 4,
          minTimeLeft: Math.max(0, Math.ceil(dronePenalty.minTimeLeft || 0)),
          islandId: state.curIslandId | 0,
        }
      : { active: false };
    try {
      if (!payload.active) localStorage.removeItem(DRONE_PENALTY_STORAGE_KEY);
      else localStorage.setItem(DRONE_PENALTY_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
    if (coop.room && coop.connected) {
      const now = performance.now();
      if (forceServer || !payload.active || now - lastDroneServerSyncMs >= 2500) {
        lastDroneServerSyncMs = now;
        coopSend({ kind: 'drone_penalty_sync', playerName: getLocalPlayerKey(), ...payload });
      }
    }
  }

  function hydrateServerGuiltAndPenalty(snap) {
    if (!snap) return;
    const myKey = getLocalPlayerKey();
    if (snap.guiltyPlayers && typeof snap.guiltyPlayers === 'object') {
      setLocalMoleGuilt(!!snap.guiltyPlayers[myKey]);
    }
    if (snap.dronePenalties && snap.dronePenalties[myKey] && snap.dronePenalties[myKey].active) {
      const sp = snap.dronePenalties[myKey];
      if (!dronePenalty.active) {
        setTimeout(() => startDronePenalty(sp.debt || 1500, sp), 250);
      }
    }
  }

  function startDronePenalty(debtAmount = 1500, restoreOpts = null) {
    ensureDronePenaltyMeshes();
    const targetIslId = restoreOpts && typeof restoreOpts.islandId === 'number' ? restoreOpts.islandId : state.curIslandId;
    const curIsl = (ISLANDS[targetIslId] && ISLANDS[targetIslId].unlocked) ? ISLANDS[targetIslId] : (ISLANDS[state.curIslandId] || ISLANDS[0]);
    const sp = spawners.find((s) => s.islandId === curIsl.id) || spawners[0];
    const dk = shipDocks.find((d) => d.islandId === curIsl.id) || shipDocks[0];
    const baseY = curIsl.y || 0;
    dronePenalty.posA.set(sp ? sp.trayPos.x : curIsl.cx - 6, baseY, sp ? sp.trayPos.z : curIsl.cz);
    dronePenalty.posB.set(dk ? dk.dropPos.x : curIsl.cx + 6, baseY, dk ? dk.dropPos.z : curIsl.cz);
    dronePenalty.t = 0.5;
    dronePenalty.carrying = false;
    dronePenalty.trips = restoreOpts ? Math.max(0, restoreOpts.trips | 0) : 0;
    dronePenalty.minTrips = restoreOpts ? Math.max(1, restoreOpts.minTrips || 4) : 4;
    dronePenalty.minTimeLeft = restoreOpts ? Math.max(0, Number(restoreOpts.minTimeLeft) || 0) : 30;
    dronePenalty.debt = restoreOpts ? Math.max(0, Math.round(restoreOpts.debt || 0)) : Math.max(1200, Math.round(debtAmount));
    dronePenalty.active = true;
    if (dronePenalty.crateMesh) dronePenalty.crateMesh.visible = false;
    player.char.root.visible = false;
    dronePenalty.droneGroup.visible = true;
    const dx = dronePenalty.posB.x - dronePenalty.posA.x;
    const dz = dronePenalty.posB.z - dronePenalty.posA.z;
    const len = Math.max(1, Math.hypot(dx, dz));
    dronePenalty.railLine.scale.set(len, 1, 1);
    dronePenalty.railLine.position.set((dronePenalty.posA.x + dronePenalty.posB.x) * 0.5, baseY + 0.08, (dronePenalty.posA.z + dronePenalty.posB.z) * 0.5);
    dronePenalty.railLine.rotation.y = Math.atan2(-dz, dx);
    dronePenalty.railLine.visible = true;
    if (dronePenalty.padA) { dronePenalty.padA.position.set(dronePenalty.posA.x, baseY + 0.12, dronePenalty.posA.z); dronePenalty.padA.visible = true; }
    if (dronePenalty.padB) { dronePenalty.padB.position.set(dronePenalty.posB.x, baseY + 0.12, dronePenalty.posB.z); dronePenalty.padB.visible = true; }
    player.pos.set((dronePenalty.posA.x + dronePenalty.posB.x) * 0.5, baseY + 1.05, (dronePenalty.posA.z + dronePenalty.posB.z) * 0.5);
    state.curIslandId = curIsl.id;
    updateDronePenaltyHUD();
    saveDronePenalty(true);
    spawnFloatText(
      new THREE.Vector3(player.pos.x, player.pos.y + 2.4, player.pos.z),
      restoreOpts ? '⛓️ DRONE DUTY RESUMED! Nice try reloading!' : '⛓️ DRONE DUTY! Shuttle crates ORANGE → CYAN until debt is paid!',
      '#f97316'
    );
  }

  function releaseDronePenalty(reason = 'Debt paid!') {
    if (!dronePenalty.active) return;
    dronePenalty.active = false;
    dronePenalty.carrying = false;
    dronePenalty.debt = 0;
    dronePenalty.minTimeLeft = 0;
    setLocalMoleGuilt(false);
    saveDronePenalty(true);
    player.char.root.visible = true;
    player.pos.y = getGroundHeight(player.pos.x, player.pos.z);
    if (dronePenalty.crateMesh) dronePenalty.crateMesh.visible = false;
    if (dronePenalty.droneGroup) dronePenalty.droneGroup.visible = false;
    if (dronePenalty.railLine) dronePenalty.railLine.visible = false;
    if (dronePenalty.padA) dronePenalty.padA.visible = false;
    if (dronePenalty.padB) dronePenalty.padB.visible = false;
    updateDronePenaltyHUD();
    sfxUnlock();
    spawnFloatText(new THREE.Vector3(player.pos.x, (player.pos.y || 0) + 3.2, player.pos.z), `✓ PAROLE GRANTED! (${reason})`, '#34d399');
  }

  function creditDronePenaltyWork(amount) {
    if (!dronePenalty.active) return;
    dronePenalty.debt = Math.max(0, dronePenalty.debt - amount);
    saveDronePenalty();
    updateDronePenaltyHUD();
    if (dronePenalty.debt <= 0 && dronePenalty.minTimeLeft <= 0 && dronePenalty.trips >= dronePenalty.minTrips) {
      releaseDronePenalty('Completed Drone Duty sentence!');
    }
  }

  if (btnDronePay) {
    btnDronePay.addEventListener('click', () => {
      if (!dronePenalty.active || dronePenalty.minTimeLeft > 0 || personalBank.piggy < dronePenalty.debt) return;
      const paid = dronePenalty.debt;
      personalBank.piggy -= paid;
      state.cash += paid;
      savePersonalBank();
      updatePersonalBankHUD();
      updateHUD();
      releaseDronePenalty(`Paid 🐷 $${paid.toLocaleString()} fine to Shared Bank!`);
    });
  }

  // Emergency Meeting & Voting Modal
  const btnMeeting = document.getElementById('btn-meeting');
  const meetingBackdrop = document.getElementById('meeting-backdrop');
  const meetingTimerEl = document.getElementById('meeting-timer');
  const meetingCluesEl = document.getElementById('meeting-clues');
  const meetingVerdictEl = document.getElementById('meeting-verdict');
  const meetingSuspectsEl = document.getElementById('meeting-suspects');
  const btnMeetingSkip = document.getElementById('btn-meeting-skip');
  const btnCloseMeeting = document.getElementById('btn-close-meeting');

  const meetingState = {
    open: false,
    timeLeft: 0,
    votes: {}, // voterId -> targetId ('SKIP' or playerId)
    myVoted: false,
    resolved: false,
  };

  function getMeetingSuspects() {
    if (coop.room && Array.isArray(coop.room.players) && coop.room.players.length > 0) {
      return coop.room.players.map((pl) => ({ id: pl.id, name: pl.name + (pl.id === coop.playerId ? ' (You)' : '') }));
    }
    return [
      { id: 'local', name: 'You (Builder)' },
      { id: 'bot_sparky', name: 'Bot Sparky (Suspicious)' },
      { id: 'bot_clank', name: 'Bot Clank' },
    ];
  }

  function renderMeetingModal() {
    if (!meetingSuspectsEl || !meetingCluesEl) return;
    const broken = machines.filter((m) => m.unlocked && m.malfunction);
    meetingCluesEl.textContent = broken.length > 0
      ? `🔍 CLUES: ${broken.map((m) => `${(m.label && m.label.tNode && m.label.tNode.textContent) || m.id} (${ISLANDS[m.islandId] ? ISLANDS[m.islandId].name : ''}: ${m.malfunctionReason || 'fault'})`).join(' · ')}`
      : '🔍 No active sabotage right now — vote if you caught someone acting sus, or Skip.';

    const tally = {};
    Object.values(meetingState.votes).forEach((tid) => { tally[tid] = (tally[tid] || 0) + 1; });

    meetingSuspectsEl.replaceChildren();
    getMeetingSuspects().forEach((s) => {
      const row = document.createElement('div');
      row.className = 'meeting-row';
      const lbl = document.createElement('span');
      lbl.textContent = `🤖 ${s.name}${tally[s.id] ? ` — 🗳️ ${tally[s.id]} vote${tally[s.id] > 1 ? 's' : ''}` : ''}`;
      const vBtn = document.createElement('button');
      vBtn.type = 'button';
      vBtn.className = 'hud-btn accent';
      vBtn.disabled = meetingState.myVoted || meetingState.resolved;
      vBtn.textContent = 'Vote Suspect';
      vBtn.addEventListener('click', () => castMeetingVote(s.id));
      row.append(lbl, vBtn);
      meetingSuspectsEl.appendChild(row);
    });
    if (btnMeetingSkip) btnMeetingSkip.disabled = meetingState.myVoted || meetingState.resolved;
  }

  function openEmergencyMeeting(callerName = 'Builder', clues = '', fromRemote = false) {
    if (meetingState.open) return;
    meetingState.open = true;
    meetingState.timeLeft = 22;
    meetingState.votes = {};
    meetingState.myVoted = false;
    meetingState.resolved = false;
    if (meetingVerdictEl) { meetingVerdictEl.hidden = true; meetingVerdictEl.textContent = ''; }
    if (meetingBackdrop) meetingBackdrop.classList.add('open');
    renderMeetingModal();
    sfxFoghorn();
    if (!fromRemote && coop.room && coop.connected) {
      coopSend({ kind: 'meeting_start', caller: callerName, clues });
    }
  }

  function recordMeetingVote(voterId, targetId) {
    if (!meetingState.open || meetingState.resolved) return;
    meetingState.votes[voterId] = targetId;
    renderMeetingModal();
    const totalVoters = (coop.room && Array.isArray(coop.room.players) && coop.room.players.length > 0) ? coop.room.players.length : 1;
    if (Object.keys(meetingState.votes).length >= totalVoters) {
      resolveEmergencyMeeting();
    }
  }

  function castMeetingVote(targetId) {
    if (meetingState.myVoted || meetingState.resolved) return;
    meetingState.myVoted = true;
    const myId = coop.playerId || 'local';
    if (coop.room && coop.connected) {
      coopSend({ kind: 'meeting_vote', voterId: myId, targetId });
    }
    recordMeetingVote(myId, targetId);
  }

  function resolveEmergencyMeeting() {
    if (meetingState.resolved) return;
    meetingState.resolved = true;
    const counts = {};
    Object.values(meetingState.votes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
    let topId = 'SKIP', topC = 0, tie = false;
    Object.entries(counts).forEach(([id, c]) => {
      if (c > topC) { topId = id; topC = c; tie = false; }
      else if (c === topC) { tie = true; }
    });
    const myId = coop.playerId || 'local';
    let msg = '⏭️ Vote skipped / tied — nobody sentenced to Drone Duty.';
    if (!tie && topId !== 'SKIP' && topC > 0) {
      const suspect = getMeetingSuspects().find((s) => s.id === topId);
      const sName = suspect ? suspect.name : topId;
      if (topId === myId && mole.guiltySinceMeeting) {
        msg = `🚨 MOLE BUSTED! ${sName} was caught red-handed — sentenced to DRONE DUTY ($1,500 debt, 30s min)!`;
        if (coop.room && coop.connected) {
          coopSend({ kind: 'meeting_verdict', targetId: myId, targetName: sName, guilty: true });
        }
        setTimeout(() => {
          if (meetingBackdrop) meetingBackdrop.classList.remove('open');
          meetingState.open = false;
          startDronePenalty(1500);
        }, 1600);
      } else if (topId === myId) {
        msg = `✓ NOT GUILTY! ${sName} has clean hands — ACQUITTED! False accusers fined 🐷 $400!`;
        if (coop.room && coop.connected) {
          coopSend({ kind: 'meeting_verdict', targetId: myId, targetName: sName, guilty: false });
        }
      } else {
        msg = `⚖️ ${sName} received the most votes — verifying guilt...`;
      }
    }
    if (meetingVerdictEl) {
      meetingVerdictEl.textContent = msg;
      meetingVerdictEl.hidden = false;
    }
    renderMeetingModal();
  }

  function handleRemoteMeetingVerdict(msg) {
    if (!msg) return;
    const myId = coop.playerId || 'local';
    const sName = msg.targetName || 'Teammate';
    if (msg.guilty) {
      if (meetingVerdictEl) {
        meetingVerdictEl.textContent = `🚨 MOLE BUSTED! ${sName} was guilty and sentenced to DRONE DUTY!`;
        meetingVerdictEl.hidden = false;
      }
    } else {
      let text = `✓ NOT GUILTY! ${sName} was acquitted!`;
      if (meetingState.votes[myId] === msg.targetId && msg.targetId !== myId) {
        const fine = Math.min(personalBank.piggy, 400);
        if (fine > 0) {
          personalBank.piggy -= fine;
          state.cash += fine;
          savePersonalBank();
          updatePersonalBankHUD();
          updateHUD();
        }
        text += ` ⚖️ False accusation fine: -🐷 $${fine.toLocaleString()}!`;
        sfxGateZero();
        spawnFloatText(new THREE.Vector3(player.pos.x, (player.pos.y || 0) + 3.0, player.pos.z), `⚖️ FALSE ACCUSATION FINE! -🐷 $${fine}`, '#f87171');
      }
      if (meetingVerdictEl) {
        meetingVerdictEl.textContent = text;
        meetingVerdictEl.hidden = false;
      }
    }
  }

  function updateClicheAndMeeting(dt) {
    // Animate cliché over-the-top robot cosmetics
    if (clicheHalo.visible) clicheHalo.rotation.z += dt * 2.5;
    if (clicheCape.visible) clicheCape.rotation.x = 0.25 + Math.sin(performance.now() * 0.01) * 0.14;
    if (clicheAura.visible) {
      aura1.rotation.x += dt * 2.2; aura1.rotation.y += dt * 1.8;
      aura2.rotation.y -= dt * 2.6; aura2.rotation.z += dt * 1.5;
    }
    if (shockwaveT > 0) {
      shockwaveT += dt * 2.2;
      const sc = 1 + shockwaveT * 7.5;
      shockwaveRing.scale.set(sc, sc, 1);
      shockwaveRing.material.opacity = Math.max(0, 1 - shockwaveT);
      if (shockwaveT >= 1) { shockwaveT = 0; shockwaveRing.visible = false; }
    }
    // Animate Drone Penalty hover, rotors & minimum 30s sentence countdown
    if (dronePenalty.active) {
      if (dronePenalty.minTimeLeft > 0) {
        const prevSec = Math.ceil(dronePenalty.minTimeLeft);
        dronePenalty.minTimeLeft = Math.max(0, dronePenalty.minTimeLeft - dt);
        if (Math.ceil(dronePenalty.minTimeLeft) !== prevSec) { saveDronePenalty(); updateDronePenaltyHUD(); }
      }
      if (dronePenalty.debt <= 0 && dronePenalty.minTimeLeft <= 0 && dronePenalty.trips >= dronePenalty.minTrips) {
        releaseDronePenalty('Completed Drone Duty sentence!');
      }
      if (dronePenalty.droneGroup) {
        dronePenalty.droneGroup.position.set(player.pos.x, player.pos.y + Math.sin(performance.now() * 0.008) * 0.15, player.pos.z);
        dronePenalty.droneGroup.rotation.y = player.rotY;
        dronePenalty.droneGroup.userData.rotors.forEach((r) => { r.rotation.y += dt * 28; });
      }
    }
    // Pulse Meeting button when any machine is sabotaged
    if (btnMeeting) {
      const hasSab = machines.some((m) => m.unlocked && m.malfunction && m.malfunctionReason === 'sabotage');
      btnMeeting.classList.toggle('alert', hasSab);
    }
    // Countdown Emergency Meeting timer
    if (meetingState.open && !meetingState.resolved) {
      meetingState.timeLeft -= dt;
      if (meetingTimerEl) meetingTimerEl.textContent = `${Math.max(0, Math.ceil(meetingState.timeLeft))}s`;
      if (meetingState.timeLeft <= 0) resolveEmergencyMeeting();
    }
    updateLogicRepairAndDrift(dt);
    updateContinuousEconomy(dt);
  }

  if (btnMeeting) btnMeeting.addEventListener('click', () => openEmergencyMeeting((coopNameIn && coopNameIn.value.trim()) || 'Builder'));
  if (btnMeetingSkip) btnMeetingSkip.addEventListener('click', () => castMeetingVote('SKIP'));
  if (btnCloseMeeting && meetingBackdrop) {
    btnCloseMeeting.addEventListener('click', () => {
      meetingBackdrop.classList.remove('open');
      meetingState.open = false;
    });
  }

  /* =========================================================================
     GATES-TRAINER & ASSEMBLER MACHINE REPAIR WORKBENCH + LOGIC DRIFT
     (Per-machine schematic wiring, block ops table, filter gating, & ASM mode)
     ========================================================================= */
  const btnRepairFault = document.getElementById('btn-repair-fault');
  const repairBackdrop = document.getElementById('repair-backdrop');
  const repairTitleEl = document.getElementById('repair-title');
  const repairPassBadgeEl = document.getElementById('repair-pass-badge');
  const btnRepairUndo = document.getElementById('btn-repair-undo');
  const btnRepairClear = document.getElementById('btn-repair-clear');
  const btnCloseRepair = document.getElementById('btn-close-repair');
  const repairModeBarEl = document.getElementById('repair-mode-bar');
  const btnRepairModeGate = document.getElementById('btn-repair-mode-gate');
  const btnRepairModeAsm = document.getElementById('btn-repair-mode-asm');
  const repairPromptEl = document.getElementById('repair-prompt');
  const repairRulesEl = document.getElementById('repair-rules');
  const repairSchematicWrap = document.getElementById('repair-schematic-wrap');
  const repairSvgEl = document.getElementById('repair-svg');
  const repairPaletteEl = document.getElementById('repair-palette');
  const repairAsmWrap = document.getElementById('repair-asm-wrap');
  const repairAsmProgEl = document.getElementById('repair-asm-prog');
  const repairAsmPaletteEl = document.getElementById('repair-asm-palette');
  const repairOpsBodyEl = document.getElementById('repair-ops-body');
  const repairFeedbackEl = document.getElementById('repair-feedback');

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const REJECT_VAL = '__REJECT__';
  const JAM_VAL = '__JAM__';

  function fmtBlockVal(v) {
    if (v === REJECT_VAL) return 'REJECT';
    if (v === JAM_VAL) return '💥 JAM';
    if (v === null || v === undefined) return '—';
    if (v === 1024) return '1KB (1024)';
    if (v === 4096) return '4096 SIMD';
    return String(v);
  }

  // Chip definitions for the schematic workbench
  const CHIP_DEFS = {
    NOT:       { label: 'NOT',        arity: 1, isFilter: false, eval: (a) => (a === 0 ? 1 : 0) },
    AND:       { label: 'AND',        arity: 2, isFilter: false, eval: (a, b) => (a === 1 && b === 1 ? 1 : 0) },
    XOR:       { label: 'XOR',        arity: 2, isFilter: false, eval: (a, b) => ((a === 1) !== (b === 1) ? 1 : 0) },
    OR:        { label: 'OR',         arity: 2, isFilter: false, eval: (a, b) => (a === 1 || b === 1 ? 1 : 0) },
    ADDER2:    { label: 'ADD (1+1→2)',arity: 2, isFilter: false, eval: (a, b) => (a === 1 && b === 1 ? 2 : 0) },
    SHL1:      { label: 'SHL <<1',    arity: 1, isFilter: false, eval: (a) => (typeof a === 'number' ? a * 2 : a) },
    SHL2:      { label: 'SHL <<2',    arity: 1, isFilter: false, eval: (a) => (typeof a === 'number' ? a * 4 : a) },
    SHL3:      { label: 'SHL <<3',    arity: 1, isFilter: false, eval: (a) => (typeof a === 'number' ? a * 8 : a) },
    PACK255:   { label: 'PACK 255',   arity: 2, isFilter: false, eval: (a, b) => (a === 64 && b === 64 ? 255 : (a === 64 && b === undefined ? 255 : JAM_VAL)) },
    PACK255_1: { label: 'PACK 255',   arity: 1, isFilter: false, eval: (a) => (a === 64 ? 255 : JAM_VAL) },
    PACK1KB:   { label: 'PACK 1KB',   arity: 2, isFilter: false, eval: (a, b) => ((a === 255 && b === 255) || (a === 32 && b === 64) ? 1024 : JAM_VAL) },
    SIMD4096:  { label: 'SIMD ×64',   arity: 1, isFilter: false, eval: (a) => (a === 64 ? 4096 : JAM_VAL) },
    FLT16:     { label: 'FILTER ==16', arity: 1, isFilter: true, accept: (a) => a === 16 },
    FLT32:     { label: 'FILTER ==32', arity: 1, isFilter: true, accept: (a) => a === 32 },
    FLT64:     { label: 'FILTER ==64', arity: 1, isFilter: true, accept: (a) => a === 64 },
    FLT255:    { label: 'FILTER ==255',arity: 1, isFilter: true, accept: (a) => a === 255 },
    FLT64_2:   { label: 'FILTER 64+64',arity: 2, isFilter: true, accept: (a, b) => a === 64 && b === 64 },
    FLT255_2:  { label: 'FILTER 255+255', arity: 2, isFilter: true, accept: (a, b) => a === 255 && b === 255 },
    FLT32_64:  { label: 'FILTER 32+64',arity: 2, isFilter: true, accept: (a, b) => a === 32 && b === 64 },
  };

  // Assembler instruction definitions (for LVL 3+ machines supporting Gates OR Assembler)
  const ASM_DEFS = {
    LSL1:     { text: 'LSL R0, R0, #1',      desc: 'Shift left ×2',          run: (st) => { st.r0 = st.r0 * 2; } },
    LSL2:     { text: 'LSL R0, R0, #2',      desc: 'Shift left ×4',          run: (st) => { st.r0 = st.r0 * 4; } },
    LSL3:     { text: 'LSL R0, R0, #3',      desc: 'Shift left ×8',          run: (st) => { st.r0 = st.r0 * 8; } },
    ADD_R0R1: { text: 'ADD R0, R0, R1',      desc: 'Add R0 + R1',            run: (st) => { st.r0 = (st.r0 === 1 && st.r1 === 1) ? 2 : 0; } },
    PACK255:  { text: 'PACK255 R0, R0, R1',  desc: 'Pack 64+64 → 255',       run: (st) => { st.r0 = (st.r0 === 64 && (st.r1 === 64 || st.r1 === undefined)) ? 255 : JAM_VAL; } },
    PACK1KB:  { text: 'PACK1KB R0, R0, R1',  desc: 'Forge → 1024 (1KB)',     run: (st) => { st.r0 = ((st.r0 === 255 && st.r1 === 255) || (st.r0 === 32 && st.r1 === 64)) ? 1024 : JAM_VAL; } },
    VSHL6:    { text: 'VSHL.U32 V0, V0, #6', desc: '4-Lane SIMD 64 → 4096',  run: (st) => { st.r0 = (st.r0 === 64) ? 4096 : JAM_VAL; } },
    FLT16:    { text: 'CMP R0, #16 ; BNE REJECT',  desc: 'Reject non-16',   isFilter: true, run: (st) => { if (st.r0 !== 16) st.rejected = true; } },
    FLT32:    { text: 'CMP R0, #32 ; BNE REJECT',  desc: 'Reject non-32',   isFilter: true, run: (st) => { if (st.r0 !== 32) st.rejected = true; } },
    FLT64:    { text: 'CMP R0, #64 ; BNE REJECT',  desc: 'Reject non-64',   isFilter: true, run: (st) => { if (st.r0 !== 64) st.rejected = true; } },
    FLT64_2:  { text: 'AND R2, R0, R1 ; CMP #64',  desc: 'Require 64+64',   isFilter: true, run: (st) => { if (!(st.r0 === 64 && st.r1 === 64)) st.rejected = true; } },
    FLT255_2: { text: 'AND R2, R0, R1 ; CMP #255', desc: 'Require 255+255', isFilter: true, run: (st) => { if (!(st.r0 === 255 && st.r1 === 255)) st.rejected = true; } },
    FLT32_64: { text: 'CMP R0,#32 ; CMP R1,#64',   desc: 'Require 32+64',   isFilter: true, run: (st) => { if (!(st.r0 === 32 && st.r1 === 64)) st.rejected = true; } },
    // === Full RV32I RISC-V Instruction Set (LVL 14 -> LVL 64) ===
    RV_ADD:       { text: 'ADD a0, a0, a1',      desc: 'a0 = a0 + a1',                   run: (st) => { st.r0 = (st.r0 + (st.r1 || 0)) | 0; } },
    RV_SUB:       { text: 'SUB a0, a0, a1',      desc: 'a0 = a0 - a1',                   run: (st) => { st.r0 = (st.r0 - (st.r1 || 0)) | 0; } },
    RV_AND:       { text: 'AND a0, a0, a1',      desc: 'a0 = a0 & a1',                   run: (st) => { st.r0 = (st.r0 & (st.r1 || 0)) | 0; } },
    RV_OR:        { text: 'OR a0, a0, a1',       desc: 'a0 = a0 | a1',                   run: (st) => { st.r0 = (st.r0 | (st.r1 || 0)) | 0; } },
    RV_XOR:       { text: 'XOR a0, a0, a1',      desc: 'a0 = a0 ^ a1',                   run: (st) => { st.r0 = (st.r0 ^ (st.r1 || 0)) | 0; } },
    RV_ADDI1:     { text: 'ADDI a0, a0, 1',      desc: 'a0 = a0 + 1',                    run: (st) => { st.r0 = (st.r0 + 1) | 0; } },
    RV_ADDI_M1:   { text: 'ADDI a0, a0, -1',     desc: 'a0 = a0 - 1',                    run: (st) => { st.r0 = (st.r0 - 1) | 0; } },
    RV_ADDI4:     { text: 'ADDI a0, a0, 4',      desc: 'a0 = a0 + 4 (word offset)',      run: (st) => { st.r0 = (st.r0 + 4) | 0; } },
    RV_ADDI8:     { text: 'ADDI a0, a0, 8',      desc: 'a0 = a0 + 8 (struct field)',     run: (st) => { st.r0 = (st.r0 + 8) | 0; } },
    RV_ADDI_M16:  { text: 'ADDI sp, sp, -16',    desc: 'Allocate 16B stack frame',       run: (st) => { st.sp = (st.sp - 16) | 0; } },
    RV_ADDI_P16:  { text: 'ADDI sp, sp, 16',     desc: 'Restore 16B stack frame',        run: (st) => { st.sp = (st.sp + 16) | 0; } },
    RV_SLLI1:     { text: 'SLLI a0, a0, 1',      desc: 'a0 = a0 << 1 (×2)',              run: (st) => { st.r0 = (st.r0 << 1) | 0; } },
    RV_SLLI2:     { text: 'SLLI a0, a0, 2',      desc: 'a0 = a0 << 2 (×4)',              run: (st) => { st.r0 = (st.r0 << 2) | 0; } },
    RV_SLLI3:     { text: 'SLLI a0, a0, 3',      desc: 'a0 = a0 << 3 (×8)',              run: (st) => { st.r0 = (st.r0 << 3) | 0; } },
    RV_SLLI4:     { text: 'SLLI a0, a0, 4',      desc: 'a0 = a0 << 4 (×16)',             run: (st) => { st.r0 = (st.r0 << 4) | 0; } },
    RV_SLLI10:    { text: 'SLLI a0, a0, 10',     desc: 'a0 = a0 << 10 (PTE VPN shift)',  run: (st) => { st.r0 = (st.r0 << 10) | 0; } },
    RV_SRLI1:     { text: 'SRLI a0, a0, 1',      desc: 'a0 = a0 >>> 1 (unsigned ÷2)',    run: (st) => { st.r0 = (st.r0 >>> 1); } },
    RV_SRLI2:     { text: 'SRLI a0, a0, 2',      desc: 'a0 = a0 >>> 2 (unsigned ÷4)',    run: (st) => { st.r0 = (st.r0 >>> 2); } },
    RV_SRLI4:     { text: 'SRLI a0, a0, 4',      desc: 'a0 = a0 >>> 4 (high nibble)',    run: (st) => { st.r0 = (st.r0 >>> 4); } },
    RV_SRLI8:     { text: 'SRLI a0, a0, 8',      desc: 'a0 = a0 >>> 8 (high byte)',      run: (st) => { st.r0 = (st.r0 >>> 8); } },
    RV_SRAI1:     { text: 'SRAI a0, a0, 1',      desc: 'a0 = a0 >> 1 (signed ÷2)',       run: (st) => { st.r0 = (st.r0 >> 1); } },
    RV_ANDI_0F:   { text: 'ANDI a0, a0, 0x0F',   desc: 'Mask low 4-bit nibble',          run: (st) => { st.r0 = (st.r0 & 0x0F); } },
    RV_ANDI_FF:   { text: 'ANDI a0, a0, 0xFF',   desc: 'Mask low 8-bit byte',            run: (st) => { st.r0 = (st.r0 & 0xFF); } },
    RV_ANDI_N4:   { text: 'ANDI a0, a0, -4',     desc: 'Align down to 4B word boundary', run: (st) => { st.r0 = (st.r0 & -4); } },
    RV_ANDI_1:    { text: 'ANDI a0, a0, 1',      desc: 'Extract LSB (parity/odd bit)',   run: (st) => { st.r0 = (st.r0 & 1); } },
    RV_ORI_1:     { text: 'ORI a0, a0, 1',       desc: 'Set bit 0 (Valid / Odd flag)',   run: (st) => { st.r0 = (st.r0 | 1); } },
    RV_ORI_7:     { text: 'ORI a0, a0, 0x07',    desc: 'Set R|W|V PTE flags (0b111)',    run: (st) => { st.r0 = (st.r0 | 0x07); } },
    RV_XORI_NOT:  { text: 'XORI a0, a0, -1',     desc: 'Bitwise NOT (~a0)',              run: (st) => { st.r0 = (~st.r0) | 0; } },
    RV_XORI_0F:   { text: 'XORI a0, a0, 0x0F',   desc: 'Flip low 4 bits',                run: (st) => { st.r0 = (st.r0 ^ 0x0F); } },
    RV_XORI_1:    { text: 'XORI a0, a0, 1',      desc: 'Toggle bit 0',                   run: (st) => { st.r0 = (st.r0 ^ 1); } },
    RV_SLT:       { text: 'SLT a0, a0, a1',      desc: 'a0 = (a0 < a1) ? 1 : 0',         run: (st) => { st.r0 = (st.r0 < (st.r1 || 0)) ? 1 : 0; } },
    RV_SAVE_T0:   { text: 'MV t0, a0',           desc: 'Copy a0 into temp t0',           run: (st) => { st.t0 = st.r0; } },
    RV_ADD_T0:    { text: 'ADD a0, a0, t0',      desc: 'a0 = a0 + t0',                   run: (st) => { st.r0 = (st.r0 + st.t0) | 0; } },
    RV_SUB_T0:    { text: 'SUB a0, a0, t0',      desc: 'a0 = a0 - t0',                   run: (st) => { st.r0 = (st.r0 - st.t0) | 0; } },
    RV_AND_T0:    { text: 'AND a0, a0, t0',      desc: 'a0 = a0 & t0',                   run: (st) => { st.r0 = (st.r0 & st.t0) | 0; } },
    RV_XOR_T0:    { text: 'XOR a0, a0, t0',      desc: 'a0 = a0 ^ t0',                   run: (st) => { st.r0 = (st.r0 ^ st.t0) | 0; } },
    RV_OR_T0:     { text: 'OR a0, a0, t0',       desc: 'a0 = a0 | t0',                   run: (st) => { st.r0 = (st.r0 | st.t0) | 0; } },
    RV_SLLI2_A1:  { text: 'SLLI a1, a1, 2',      desc: 'a1 = a1 << 2 (idx × 4)',         run: (st) => { st.r1 = ((st.r1 || 0) << 2) | 0; } },
    RV_ANDI_A1_F: { text: 'ANDI a1, a1, 0x0F',   desc: 'Mask a1 low nibble',             run: (st) => { st.r1 = ((st.r1 || 0) & 0x0F); } },
    RV_SW_RA:     { text: 'SW ra, 12(sp)',       desc: 'Save return addr on stack',      run: (st) => { st.savedRa = (st.sp < 1024); } },
    RV_LW_RA:     { text: 'LW ra, 12(sp)',       desc: 'Restore return addr from stack', run: (st) => { if (!st.savedRa || st.sp !== 1008) st.rejected = true; else st.restoredRa = true; } },
    RV_RET_CHK:   { text: 'RET (verify sp==0)',  desc: 'Return; reject if sp leaked!',   run: (st) => { if (st.sp !== 1024 || !st.restoredRa) st.rejected = true; else st.returned = true; } },
    RV_BEQ_Z_REJ: { text: 'BEQ a0, x0, REJECT',  desc: 'Reject if a0 == 0',              isFilter: true, run: (st) => { if (st.r0 === 0) st.rejected = true; } },
    RV_BLT_Z_REJ: { text: 'BLT a0, x0, REJECT',  desc: 'Reject if a0 < 0',               isFilter: true, run: (st) => { if (st.r0 < 0) st.rejected = true; } },
    RV_BNE_AL_REJ:{ text: 'ANDI t1,a0,3 ; BNEZ REJ', desc: 'Reject unaligned addr',      isFilter: true, run: (st) => { if ((st.r0 & 3) !== 0) st.rejected = true; } },
    RV_BGE_16_REJ:{ text: 'BGE a0, 16, REJECT',  desc: 'Reject if a0 >= 16 (OOB)',       isFilter: true, run: (st) => { if (st.r0 >= 16) st.rejected = true; } },
  };

  // Full 51-level RV32I RISC-V Assembly Curriculum (LVL 14 -> LVL 64)
  const RV32I_PUZZLES = [
    // Sector 1: Bitwise ALU (LVL 14-19)
    { goal: 'RV32I Bitmask: Extract the low 4-bit nibble of a0.', rules: 'ANDI a0, a0, 0x0F keeps bits 0..3 and clears bits 4..31.', inputs: ['A'], asmPalette: ['RV_ANDI_0F', 'RV_ANDI_FF', 'RV_ORI_1', 'RV_SRLI4'], rows: [{ a: 0x2A, want: 0x0A, label: '0x2A → 0x0A' }, { a: 0xF3, want: 0x03, label: '0xF3 → 0x03' }, { a: 0x10, want: 0x00, label: '0x10 → 0x00' }] },
    { goal: 'RV32I Shift: Multiply a0 by 4 using a single left shift.', rules: 'SLLI a0, a0, 2 shifts left by 2 bits (×4).', inputs: ['A'], asmPalette: ['RV_SLLI1', 'RV_SLLI2', 'RV_SLLI3', 'RV_SRLI2'], rows: [{ a: 3, want: 12, label: '3 → 12' }, { a: 7, want: 28, label: '7 → 28' }, { a: 16, want: 64, label: '16 → 64' }] },
    { goal: 'RV32I Flag Set: Force bit 0 (Valid flag) to 1 without changing other bits.', rules: 'ORI a0, a0, 1 sets bit 0 while preserving all upper bits.', inputs: ['A'], asmPalette: ['RV_ORI_1', 'RV_XORI_1', 'RV_ADDI1', 'RV_ANDI_1'], rows: [{ a: 4, want: 5, label: '4 → 5' }, { a: 5, want: 5, label: '5 → 5' }, { a: 0, want: 1, label: '0 → 1' }] },
    { goal: 'RV32I High Nibble: Shift down by 4 bits then mask to 4 bits.', rules: 'SRLI a0, a0, 4 moves bits 7..4 into 3..0; ANDI 0x0F isolates them.', inputs: ['A'], asmPalette: ['RV_SRLI4', 'RV_ANDI_0F', 'RV_SLLI4', 'RV_ANDI_FF'], rows: [{ a: 0xB7, want: 0x0B, label: '0xB7 → 11' }, { a: 0x15F, want: 0x05, label: '0x15F → 5' }, { a: 0x42, want: 0x04, label: '0x42 → 4' }] },
    { goal: 'RV32I Bit Flip: Invert the low 4 bits of a0, then add 1.', rules: 'XORI a0, a0, 0x0F flips bits 0..3; ADDI adds 1.', inputs: ['A'], asmPalette: ['RV_XORI_0F', 'RV_ADDI1', 'RV_ANDI_0F', 'RV_XORI_1'], rows: [{ a: 0x0A, want: 6, label: '0x0A → 6' }, { a: 0x00, want: 16, label: '0x00 → 16' }, { a: 0x0F, want: 1, label: '0x0F → 1' }] },
    { goal: 'RV32I Combine: Mask a0 to low byte (0xFF), then XOR with a1.', rules: 'ANDI a0, a0, 0xFF clears upper bytes before XOR a0, a0, a1.', inputs: ['A', 'B'], asmPalette: ['RV_ANDI_FF', 'RV_XOR', 'RV_OR', 'RV_AND'], rows: [{ a: 0x1FF, b: 0x0F, want: 0xF0, label: '0x1FF ^ 0x0F' }, { a: 0x205, b: 0x05, want: 0, label: '0x205 ^ 0x05' }] },

    // Sector 2: Two's Complement & Arithmetic (LVL 20-26)
    { goal: 'Two\'s Complement Negate: Compute -a0 using only RV32I bitwise + ADDI.', rules: 'In Two\'s Complement, -x = (~x) + 1 = XORI a0, a0, -1 then ADDI a0, a0, 1.', inputs: ['A'], asmPalette: ['RV_XORI_NOT', 'RV_ADDI1', 'RV_ADDI_M1', 'RV_XORI_1'], rows: [{ a: 5, want: -5, label: '5 → -5' }, { a: -12, want: 12, label: '-12 → 12' }, { a: 0, want: 0, label: '0 → 0' }] },
    { goal: 'RV32I Signed Halve: Divide signed a0 by 2 preserving the sign bit.', rules: 'SRAI shifts right arithmetically (sign-extending negative numbers).', inputs: ['A'], asmPalette: ['RV_SRAI1', 'RV_SRLI1', 'RV_SLLI1', 'RV_ADDI_M1'], rows: [{ a: -8, want: -4, label: '-8 → -4' }, { a: 14, want: 7, label: '14 → 7' }, { a: -2, want: -1, label: '-2 → -1' }] },
    { goal: 'Shift-Add Multiply ×3: Compute a0 × 3 without a MUL instruction!', rules: 'Save a0 in t0 (MV t0, a0), shift a0 << 1 (×2), then ADD a0, a0, t0.', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_SLLI1', 'RV_ADD_T0', 'RV_SLLI2', 'RV_SUB_T0'], rows: [{ a: 5, want: 15, label: '5 × 3 = 15' }, { a: 12, want: 36, label: '12 × 3 = 36' }, { a: 0, want: 0, label: '0 × 3 = 0' }] },
    { goal: 'Shift-Add Multiply ×5: Compute a0 × 5 using shift + add.', rules: 'MV t0, a0; SLLI a0, a0, 2 (×4); ADD a0, a0, t0.', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_SLLI2', 'RV_ADD_T0', 'RV_SLLI1', 'RV_SLLI3'], rows: [{ a: 4, want: 20, label: '4 × 5 = 20' }, { a: 9, want: 45, label: '9 × 5 = 45' }, { a: 11, want: 55, label: '11 × 5 = 55' }] },
    { goal: 'Shift-Sub Multiply ×7: Compute a0 × 7 as (a0 << 3) - a0.', rules: 'MV t0, a0; SLLI a0, a0, 3 (×8); SUB a0, a0, t0.', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_SLLI3', 'RV_SUB_T0', 'RV_ADD_T0', 'RV_SLLI2'], rows: [{ a: 3, want: 21, label: '3 × 7 = 21' }, { a: 6, want: 42, label: '6 × 7 = 42' }, { a: 10, want: 70, label: '10 × 7 = 70' }] },
    { goal: 'Difference Doubled: Compute (a0 - a1) × 2.', rules: 'SUB a0, a0, a1 then SLLI a0, a0, 1.', inputs: ['A', 'B'], asmPalette: ['RV_SUB', 'RV_ADD', 'RV_SLLI1', 'RV_SLLI2'], rows: [{ a: 10, b: 3, want: 14, label: '(10 - 3) × 2' }, { a: 4, b: 9, want: -10, label: '(4 - 9) × 2' }] },
    { goal: 'Signed Average: Compute (a0 + a1) / 2 using signed arithmetic shift.', rules: 'ADD a0, a0, a1 then SRAI a0, a0, 1.', inputs: ['A', 'B'], asmPalette: ['RV_ADD', 'RV_SUB', 'RV_SRAI1', 'RV_SRLI1'], rows: [{ a: 10, b: 6, want: 8, label: 'avg(10, 6)' }, { a: -10, b: -2, want: -6, label: 'avg(-10, -2)' }] },

    // Sector 3: Load/Store & Memory Alignment (LVL 27-33)
    { goal: '4-Byte Word Align: Round address a0 down to a 4-byte boundary.', rules: 'ANDI a0, a0, -4 clears the bottom 2 address bits (0b...1100).', inputs: ['A'], asmPalette: ['RV_ANDI_N4', 'RV_ADDI4', 'RV_SRLI2', 'RV_ANDI_0F'], rows: [{ a: 0x1003, want: 0x1000, label: '0x1003 → 0x1000' }, { a: 0x2007, want: 0x2004, label: '0x2007 → 0x2004' }, { a: 0x4000, want: 0x4000, label: '0x4000 → 0x4000' }] },
    { goal: 'Align-Up Word: Round address a0 UP to the next 4-byte boundary.', rules: 'ADDI a0, a0, 4 advances to the next word, then ANDI a0, a0, -4 aligns it cleanly.', inputs: ['A'], asmPalette: ['RV_ADDI4', 'RV_ANDI_N4', 'RV_ADDI1', 'RV_SLLI2'], rows: [{ a: 0x1000, want: 0x1004, label: '0x1000 → 0x1004' }, { a: 0x1002, want: 0x1004, label: '0x1002 → 0x1004' }, { a: 0x1005, want: 0x1008, label: '0x1005 → 0x1008' }] },
    { goal: '32-Bit Array Address: Compute &arr[idx] = base(a0) + idx(a1) × 4.', rules: 'SLLI a1, a1, 2 scales the index by sizeof(uint32_t)=4, then ADD a0, a0, a1.', inputs: ['A', 'B'], asmPalette: ['RV_SLLI2_A1', 'RV_ADD', 'RV_SLLI2', 'RV_ADDI4'], rows: [{ a: 0x1000, b: 3, want: 0x100C, label: '0x1000 + [3]' }, { a: 0x2000, b: 5, want: 0x2014, label: '0x2000 + [5]' }] },
    { goal: 'Struct Field Address: Compute &arr[idx].field2 = base(a0) + idx(a1)*4 + 8.', rules: 'Scale a1 << 2, add to a0, then add struct offset 8 (ADDI a0, a0, 8).', inputs: ['A', 'B'], asmPalette: ['RV_SLLI2_A1', 'RV_ADD', 'RV_ADDI8', 'RV_ADDI4'], rows: [{ a: 0x1000, b: 2, want: 0x1010, label: '0x1000+[2]+8' }, { a: 0x2000, b: 1, want: 0x200C, label: '0x2000+[1]+8' }] },
    { goal: 'Byte Lane 1 Extract: Extract bits 15..8 from a 32-bit word.', rules: 'SRLI a0, a0, 8 then ANDI a0, a0, 0xFF.', inputs: ['A'], asmPalette: ['RV_SRLI8', 'RV_ANDI_FF', 'RV_SRLI4', 'RV_ANDI_0F'], rows: [{ a: 0x123456, want: 0x34, label: '0x123456 → 0x34' }, { a: 0x00AB99, want: 0xAB, label: '0x00AB99 → 0xAB' }] },
    { goal: 'Aligned Stride: Align base a0 to 4B, then add idx(a1)*4.', rules: 'ANDI a0, a0, -4; SLLI a1, a1, 2; ADD a0, a0, a1.', inputs: ['A', 'B'], asmPalette: ['RV_ANDI_N4', 'RV_SLLI2_A1', 'RV_ADD', 'RV_ADDI4'], rows: [{ a: 0x1003, b: 2, want: 0x1008, label: 'align(1003)+[2]' }, { a: 0x2001, b: 4, want: 0x2010, label: 'align(2001)+[4]' }] },
    { goal: 'DMA Word Count: Convert byte size a0 to 32-bit words, plus 1 header word.', rules: 'SRLI a0, a0, 2 (÷4) then ADDI a0, a0, 1.', inputs: ['A'], asmPalette: ['RV_SRLI2', 'RV_ADDI1', 'RV_SLLI2', 'RV_ANDI_N4'], rows: [{ a: 64, want: 17, label: '64B → 17 words' }, { a: 16, want: 5, label: '16B → 5 words' }] },

    // Sector 4: Branches & Control Flow (LVL 34-40)
    { goal: 'Null Pointer Guard: Reject a0 == 0, otherwise add field offset +4.', rules: 'BEQ a0, x0, REJECT traps null pointers before dereferencing +4.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BEQ_Z_REJ', 'RV_ADDI4', 'RV_ADDI8', 'RV_BLT_Z_REJ'], rows: [{ a: 0x1000, want: 0x1004, label: '0x1000 → +4' }, { a: 0, want: REJECT_VAL, label: 'NULL (0)', isJunk: true }] },
    { goal: 'Non-Negative Guard: Reject a0 < 0, otherwise double a0 (<<1).', rules: 'BLT a0, x0, REJECT catches negative values before SLLI a0, a0, 1.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BLT_Z_REJ', 'RV_SLLI1', 'RV_BEQ_Z_REJ', 'RV_SRAI1'], rows: [{ a: 7, want: 14, label: '7 → 14' }, { a: -3, want: REJECT_VAL, label: '-3 (NEG)', isJunk: true }] },
    { goal: 'Alignment Trap: Reject unaligned addresses (a0 & 3 != 0), else add +8.', rules: 'ANDI t1,a0,3 ; BNEZ REJ enforces strict 4-byte hardware alignment.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BNE_AL_REJ', 'RV_ADDI8', 'RV_ADDI4', 'RV_ANDI_N4'], rows: [{ a: 0x4004, want: 0x400C, label: '0x4004 → +8' }, { a: 0x4002, want: REJECT_VAL, label: '0x4002 (UNALIGN)', isJunk: true }] },
    { goal: 'Array Bounds Check: Reject a0 < 0 OR a0 >= 16, else scale by ×4.', rules: 'Chain BLT a0, x0, REJECT + BGE a0, 16, REJECT before SLLI a0, a0, 2.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BLT_Z_REJ', 'RV_BGE_16_REJ', 'RV_SLLI2', 'RV_SLLI1'], rows: [{ a: 5, want: 20, label: 'idx 5 → 20' }, { a: -1, want: REJECT_VAL, label: 'idx -1 (OOB)', isJunk: true }, { a: 16, want: REJECT_VAL, label: 'idx 16 (OOB)', isJunk: true }] },
    { goal: 'Less-Than Predicate: Output 1 if a0 < a1, else 0, then flip bit 0 (a0 >= a1).', rules: 'SLT a0, a0, a1 gives (a0 < a1); XORI a0, a0, 1 inverts it to (a0 >= a1)!', inputs: ['A', 'B'], asmPalette: ['RV_SLT', 'RV_XORI_1', 'RV_SUB', 'RV_ORI_1'], rows: [{ a: 3, b: 8, want: 0, label: '3 >= 8 → 0' }, { a: 8, b: 3, want: 1, label: '8 >= 3 → 1' }, { a: 5, b: 5, want: 1, label: '5 >= 5 → 1' }] },
    { goal: 'Safe Pointer + Align: Reject NULL (0) AND unaligned addr, then +4.', rules: 'Chain BEQ a0, x0, REJECT + alignment check + ADDI a0, a0, 4.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BEQ_Z_REJ', 'RV_BNE_AL_REJ', 'RV_ADDI4', 'RV_ADDI8'], rows: [{ a: 0x2000, want: 0x2004, label: '0x2000 → +4' }, { a: 0, want: REJECT_VAL, label: 'NULL (0)', isJunk: true }, { a: 0x2001, want: REJECT_VAL, label: '0x2001 (UNALIGN)', isJunk: true }] },
    { goal: 'Guarded ×3 Kernel: Reject a0 <= 0 (0 or neg), then compute a0 × 3.', rules: 'BEQ zero + BLT neg guards, then MV t0, a0; SLLI 1; ADD t0.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BEQ_Z_REJ', 'RV_BLT_Z_REJ', 'RV_SAVE_T0', 'RV_SLLI1', 'RV_ADD_T0'], rows: [{ a: 6, want: 18, label: '6 → 18' }, { a: 0, want: REJECT_VAL, label: '0 (ZERO)', isJunk: true }, { a: -4, want: REJECT_VAL, label: '-4 (NEG)', isJunk: true }] },

    // Sector 5: Stack Frames & RISC-V ABI (LVL 41-48)
    { requiresAbiFrame: true, goal: 'RISC-V Function Prologue/Epilogue: Allocate 16B stack, save ra, a0+1, restore ra, free stack, RET.', rules: 'ABI requires balanced sp (-16 then +16) and SW/LW ra before RET.', inputs: ['A'], asmPalette: ['RV_ADDI_M16', 'RV_SW_RA', 'RV_ADDI1', 'RV_LW_RA', 'RV_ADDI_P16', 'RV_RET_CHK'], rows: [{ a: 10, want: 11, label: 'call(10) → 11' }, { a: 99, want: 100, label: 'call(99) → 100' }] },
    { requiresAbiFrame: true, goal: 'ABI Doubler Frame: Proper 16B stack frame around SLLI a0, a0, 1.', rules: 'ADDI sp,-16 → SW ra → SLLI a0,a0,1 → LW ra → ADDI sp,16 → RET.', inputs: ['A'], asmPalette: ['RV_ADDI_M16', 'RV_SW_RA', 'RV_SLLI1', 'RV_LW_RA', 'RV_ADDI_P16', 'RV_RET_CHK'], rows: [{ a: 7, want: 14, label: 'call(7) → 14' }, { a: 21, want: 42, label: 'call(21) → 42' }] },
    { requiresAbiFrame: true, goal: 'ABI Add Function: Proper 16B stack frame returning a0 + a1.', rules: 'Allocate frame, save ra, ADD a0, a0, a1, restore ra, free frame, RET.', inputs: ['A', 'B'], asmPalette: ['RV_ADDI_M16', 'RV_SW_RA', 'RV_ADD', 'RV_LW_RA', 'RV_ADDI_P16', 'RV_RET_CHK'], rows: [{ a: 12, b: 30, want: 42, label: 'add(12, 30)' }, { a: 7, b: -2, want: 5, label: 'add(7, -2)' }] },
    { requiresAbiFrame: true, goal: 'ABI Sub Function: Proper 16B stack frame returning a0 - a1.', rules: 'Allocate frame, save ra, SUB a0, a0, a1, restore ra, free frame, RET.', inputs: ['A', 'B'], asmPalette: ['RV_ADDI_M16', 'RV_SW_RA', 'RV_SUB', 'RV_LW_RA', 'RV_ADDI_P16', 'RV_RET_CHK'], rows: [{ a: 50, b: 8, want: 42, label: 'sub(50, 8)' }, { a: 3, b: 10, want: -7, label: 'sub(3, 10)' }] },
    { requiresAbiFrame: true, goal: 'ABI Word-Align Helper: Proper 16B stack frame returning (a0 & -4).', rules: 'Save ra on 16B stack frame, ANDI a0, a0, -4, restore ra & sp, RET.', inputs: ['A'], asmPalette: ['RV_ADDI_M16', 'RV_SW_RA', 'RV_ANDI_N4', 'RV_LW_RA', 'RV_ADDI_P16', 'RV_RET_CHK'], rows: [{ a: 0x107, want: 0x104, label: 'align(0x107)' }, { a: 0x20B, want: 0x208, label: 'align(0x20B)' }] },
    { requiresAbiFrame: true, goal: 'ABI Byte Masker: Proper 16B stack frame returning (a0 & 0xFF).', rules: 'Full RISC-V ABI frame wrapping ANDI a0, a0, 0xFF.', inputs: ['A'], asmPalette: ['RV_ADDI_M16', 'RV_SW_RA', 'RV_ANDI_FF', 'RV_LW_RA', 'RV_ADDI_P16', 'RV_RET_CHK'], rows: [{ a: 0x3A5, want: 0xA5, label: 'byte(0x3A5)' }, { a: 0x100, want: 0x00, label: 'byte(0x100)' }] },
    { requiresAbiFrame: true, goal: 'ABI XOR Cipher: Proper 16B stack frame returning (a0 ^ a1).', rules: 'Full RISC-V ABI frame wrapping XOR a0, a0, a1.', inputs: ['A', 'B'], asmPalette: ['RV_ADDI_M16', 'RV_SW_RA', 'RV_XOR', 'RV_LW_RA', 'RV_ADDI_P16', 'RV_RET_CHK'], rows: [{ a: 0xF0, b: 0x3C, want: 0xCC, label: '0xF0 ^ 0x3C' }, { a: 0x55, b: 0x55, want: 0, label: '0x55 ^ 0x55' }] },
    { requiresAbiFrame: true, goal: 'ABI Comparator: Proper 16B stack frame returning (a0 < a1).', rules: 'Full RISC-V ABI frame wrapping SLT a0, a0, a1.', inputs: ['A', 'B'], asmPalette: ['RV_ADDI_M16', 'RV_SW_RA', 'RV_SLT', 'RV_LW_RA', 'RV_ADDI_P16', 'RV_RET_CHK'], rows: [{ a: 4, b: 9, want: 1, label: '4 < 9 → 1' }, { a: 9, b: 4, want: 0, label: '9 < 4 → 0' }] },

    // Sector 6: Multi-Step RV32I Bit-Hacks (LVL 49-56)
    { goal: 'Brian Kernighan Clear LSB: Compute a0 & (a0 - 1) to clear lowest 1-bit!', rules: 'MV t0, a0; ADDI a0, a0, -1; AND a0, a0, t0.', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_ADDI_M1', 'RV_AND_T0', 'RV_OR_T0', 'RV_ADDI1'], rows: [{ a: 0b10110, want: 0b10100, label: '22 → 20' }, { a: 16, want: 0, label: '16 → 0 (pow2!)' }, { a: 12, want: 8, label: '12 → 8' }] },
    { goal: 'Isolate Lowest Set Bit: Compute a0 & (-a0) in pure RV32I!', rules: 'MV t0, a0; XORI a0, a0, -1; ADDI a0, a0, 1 (now -a0); AND a0, a0, t0.', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_XORI_NOT', 'RV_ADDI1', 'RV_AND_T0', 'RV_OR_T0'], rows: [{ a: 0b10110, want: 2, label: '22 → 2' }, { a: 12, want: 4, label: '12 → 4' }, { a: 24, want: 8, label: '24 → 8' }] },
    { goal: 'Smear Lowest Bit: Compute a0 | (a0 - 1) to set all trailing zeros to 1.', rules: 'MV t0, a0; ADDI a0, a0, -1; OR a0, a0, t0.', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_ADDI_M1', 'RV_OR_T0', 'RV_AND_T0', 'RV_XOR_T0'], rows: [{ a: 8, want: 15, label: '8 → 15' }, { a: 12, want: 15, label: '12 → 15' }, { a: 6, want: 7, label: '6 → 7' }] },
    { goal: 'Pack Two Nibbles: Pack (a0 << 4) | (a1 & 0x0F) into one byte.', rules: 'SLLI a0, a0, 4; ANDI a1, a1, 0x0F; OR a0, a0, a1.', inputs: ['A', 'B'], asmPalette: ['RV_SLLI4', 'RV_ANDI_A1_F', 'RV_OR', 'RV_AND', 'RV_SRLI4'], rows: [{ a: 0xA, b: 0x15, want: 0xA5, label: '0xA | 0x5 → 0xA5' }, { a: 0x3, b: 0xFF, want: 0x3F, label: '0x3 | 0xF → 0x3F' }] },
    { goal: 'Xorshift Hash Mix: Compute a0 ^ (a0 >>> 2) to diffuse high bits.', rules: 'MV t0, a0; SRLI a0, a0, 2; XOR a0, a0, t0.', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_SRLI2', 'RV_XOR_T0', 'RV_SLLI2', 'RV_OR_T0'], rows: [{ a: 16, want: 20, label: '16 ^ 4 = 20' }, { a: 12, want: 15, label: '12 ^ 3 = 15' }, { a: 32, want: 40, label: '32 ^ 8 = 40' }] },
    { goal: 'Gray Code Encoder: Compute Binary → Gray Code = a0 ^ (a0 >>> 1)!', rules: 'MV t0, a0; SRLI a0, a0, 1; XOR a0, a0, t0.', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_SRLI1', 'RV_XOR_T0', 'RV_SLLI1', 'RV_AND_T0'], rows: [{ a: 3, want: 2, label: 'bin 3 → gray 2' }, { a: 4, want: 6, label: 'bin 4 → gray 6' }, { a: 7, want: 4, label: 'bin 7 → gray 4' }] },
    { goal: '4-Bit Parity Fold: Fold a 4-bit nibble into a single parity bit (bit 0).', rules: 'Fold >>2 with XOR, then fold >>1 with XOR, then ANDI 1!', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_SRLI2', 'RV_XOR_T0', 'RV_SRLI1', 'RV_ANDI_1'], rows: [{ a: 0b1011, want: 1, label: '0b1011 (3 ones)' }, { a: 0b1100, want: 0, label: '0b1100 (2 ones)' }, { a: 0b1111, want: 0, label: '0b1111 (4 ones)' }] },
    { goal: 'Guarded Power-of-2 Clear: Reject 0, then clear lowest set bit a0 & (a0-1).', rules: 'BEQ a0, x0, REJECT; MV t0, a0; ADDI a0, a0, -1; AND a0, a0, t0.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BEQ_Z_REJ', 'RV_SAVE_T0', 'RV_ADDI_M1', 'RV_AND_T0', 'RV_OR_T0'], rows: [{ a: 16, want: 0, label: '16 → 0 (pow2)' }, { a: 10, want: 8, label: '10 → 8' }, { a: 0, want: REJECT_VAL, label: '0 (INVALID)', isJunk: true }] },

    // Sector 7: RV32I Kernel & Pipeline Mastery (LVL 57-64)
    { goal: 'Sv32 Page Table Entry: Build PTE = (PPN << 10) | 0x07 (R|W|V).', rules: 'Reject PPN==0, shift PPN left by 10 (SLLI 10), then ORI 0x07!', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BEQ_Z_REJ', 'RV_SLLI10', 'RV_ORI_7', 'RV_ORI_1', 'RV_SLLI4'], rows: [{ a: 1, want: 1031, label: 'PPN 1 → PTE 1031' }, { a: 4, want: 4103, label: 'PPN 4 → PTE 4103' }, { a: 0, want: REJECT_VAL, label: 'PPN 0 (NULL)', isJunk: true }] },
    { goal: 'MMIO CSR RMW: Mask low byte (0xFF), set R|W|V flags (0x07), then toggle bit 0.', rules: 'ANDI 0xFF → ORI 0x07 → XORI 1 leaves R|W set and V cleared (0x06)!', inputs: ['A'], asmPalette: ['RV_ANDI_FF', 'RV_ORI_7', 'RV_XORI_1', 'RV_ORI_1', 'RV_ANDI_0F'], rows: [{ a: 0x120, want: 0x26, label: '0x120 → 0x26' }, { a: 0x301, want: 0x06, label: '0x301 → 0x06' }] },
    { goal: 'mtvec Trap Vector: Reject NULL, align a0 to 4B, and set Vectored Mode (bit 0 = 1).', rules: 'BEQ zero REJ → ANDI -4 → ORI 1 sets RISC-V vectored trap mode!', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BEQ_Z_REJ', 'RV_ANDI_N4', 'RV_ORI_1', 'RV_ORI_7', 'RV_ADDI4'], rows: [{ a: 0x8003, want: 0x8001, label: '0x8003 → vec 0x8001' }, { a: 0x4004, want: 0x4005, label: '0x4004 → vec 0x4005' }, { a: 0, want: REJECT_VAL, label: 'NULL (0)', isJunk: true }] },
    { goal: 'Multiply ×10 Kernel: Compute a0 × 10 = ((a0 << 2) + a0) << 1.', rules: 'MV t0, a0; SLLI 2 (×4); ADD t0 (×5); SLLI 1 (×10).', inputs: ['A'], asmPalette: ['RV_SAVE_T0', 'RV_SLLI2', 'RV_ADD_T0', 'RV_SLLI1', 'RV_SLLI3'], rows: [{ a: 3, want: 30, label: '3 × 10 = 30' }, { a: 7, want: 70, label: '7 × 10 = 70' }, { a: 12, want: 120, label: '12 × 10 = 120' }] },
    { goal: 'Guarded ×6 Kernel: Reject a0 < 0, compute a0 × 6 = ((a0 << 1) + a0) << 1.', rules: 'BLT neg REJ; MV t0, a0; SLLI 1; ADD t0; SLLI 1.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BLT_Z_REJ', 'RV_SAVE_T0', 'RV_SLLI1', 'RV_ADD_T0', 'RV_SLLI2'], rows: [{ a: 4, want: 24, label: '4 × 6 = 24' }, { a: 9, want: 54, label: '9 × 6 = 54' }, { a: -2, want: REJECT_VAL, label: '-2 (NEG)', isJunk: true }] },
    { goal: 'TLB Tag Hash: Reject 0, extract low byte, mix a0 ^ (a0 >>> 2), set Valid bit.', rules: 'BEQ zero REJ; ANDI 0xFF; MV t0, a0; SRLI 2; XOR t0; ORI 1.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BEQ_Z_REJ', 'RV_ANDI_FF', 'RV_SAVE_T0', 'RV_SRLI2', 'RV_XOR_T0', 'RV_ORI_1'], rows: [{ a: 0x110, want: 21, label: '0x110 → 21' }, { a: 0x220, want: 41, label: '0x220 → 41' }, { a: 0, want: REJECT_VAL, label: '0 (INVALID)', isJunk: true }] },
    { goal: 'Hypervisor Syscall Dispatch: Reject OOB (<0 or >=16), scale ×4, add offset +8, and set Valid bit 0.', rules: 'BLT neg REJ; BGE 16 REJ; SLLI 2; ADDI 8; ORI 1.', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BLT_Z_REJ', 'RV_BGE_16_REJ', 'RV_SLLI2', 'RV_ADDI8', 'RV_ORI_1'], rows: [{ a: 2, want: 17, label: 'sys 2 → 17' }, { a: 5, want: 29, label: 'sys 5 → 29' }, { a: -1, want: REJECT_VAL, label: '-1 (OOB)', isJunk: true }, { a: 16, want: REJECT_VAL, label: '16 (OOB)', isJunk: true }] },
    { goal: 'LVL 64 SINGULARITY KERNEL: Reject 0 and negative inputs, then compute a0 × 10 using shift-add!', rules: 'Final Exam! BEQ 0 REJ; BLT 0 REJ; MV t0, a0; SLLI 2; ADD t0; SLLI 1 — exact 6-instruction RV32I kernel!', inputs: ['A'], needsFilter: true, asmPalette: ['RV_BEQ_Z_REJ', 'RV_BLT_Z_REJ', 'RV_SAVE_T0', 'RV_SLLI2', 'RV_ADD_T0', 'RV_SLLI1'], rows: [{ a: 6, want: 60, label: '6 → 60' }, { a: 15, want: 150, label: '15 → 150' }, { a: 0, want: REJECT_VAL, label: '0 (ZERO)', isJunk: true }, { a: -5, want: REJECT_VAL, label: '-5 (NEG)', isJunk: true }] },
  ];

  function getMachineRepairSpec(m) {
    const id = m ? m.id : '';
    const type = m ? m.type : 'not';
    const islId = m ? (m.islandId || 0) : 0;

    // LVL 14 -> LVL 64: Progressive Full RV32I RISC-V Assembly Challenges
    if (islId >= 14) {
      const idx = Math.max(0, Math.min(RV32I_PUZZLES.length - 1, islId - 14));
      const p = RV32I_PUZZLES[idx];
      return {
        goal: p.goal,
        rules: p.rules,
        inputs: p.inputs,
        palette: [],
        allowAsm: true,
        defaultMode: 'asm',
        asmOnly: true,
        asmPalette: p.asmPalette,
        needsFilter: !!p.needsFilter,
        requiresAbiFrame: !!p.requiresAbiFrame,
        rows: p.rows,
      };
    }

    // LVL 1 & LVL 2 NOT gates
    if (type === 'not') {
      return {
        goal: 'Wire in a NOT gate to invert incoming 0 blocks into 1 blocks.',
        rules: 'NOT flips the bit: 0 → 1, 1 → 0.',
        inputs: ['A'],
        palette: ['NOT', 'AND', 'OR', 'XOR'],
        allowAsm: false,
        rows: [
          { a: 0, want: 1, label: '0 (Raw)' },
          { a: 1, want: 0, label: '1' },
        ],
      };
    }
    // LVL 1 AND PRESS
    if (type === 'and') {
      return {
        goal: 'Wire in an AND gate so Yellow 1 outputs only when BOTH inputs are 1.',
        rules: 'AND = 1 only when A=1 and B=1.',
        inputs: ['A', 'B'],
        palette: ['AND', 'OR', 'XOR', 'NOT'],
        allowAsm: false,
        rows: [
          { a: 0, b: 0, want: 0, label: '0 + 0' },
          { a: 0, b: 1, want: 0, label: '0 + 1' },
          { a: 1, b: 0, want: 0, label: '1 + 0' },
          { a: 1, b: 1, want: 1, label: '1 + 1 (Yellow 1)' },
        ],
      };
    }
    // LVL 1 XOR FORGE
    if (type === 'xor') {
      return {
        goal: 'Wire in an XOR gate so Violet 1 outputs when A and B differ (1 + 0).',
        rules: 'XOR = 1 when inputs are different.',
        inputs: ['A', 'B'],
        palette: ['XOR', 'AND', 'OR', 'NOT'],
        allowAsm: false,
        rows: [
          { a: 0, b: 0, want: 0, label: '0 + 0' },
          { a: 0, b: 1, want: 1, label: '0 + 1 (Violet 1)' },
          { a: 1, b: 0, want: 1, label: '1 + 0 (Violet 1)' },
          { a: 1, b: 1, want: 0, label: '1 + 1' },
        ],
      };
    }
    // LVL 2 BINARY ADDER (1 + 1 -> 2, 0s waste)
    if (type === 'adder') {
      return {
        goal: 'Wire in ADD (or AND → SHL <<1) so 1 + 1 produces 2 while 0s waste.',
        rules: 'Either wire ADD directly, or chain AND (1+1→1) into SHL <<1 (1→2)!',
        inputs: ['A', 'B'],
        palette: ['AND', 'SHL1', 'ADDER2', 'XOR'],
        allowAsm: false,
        rows: [
          { a: 0, b: 0, want: 0, label: '0 + 0 (waste)' },
          { a: 1, b: 0, want: 0, label: '1 + 0 (waste)' },
          { a: 0, b: 1, want: 0, label: '0 + 1 (waste)' },
          { a: 1, b: 1, want: 2, label: '1 + 1 → 2' },
        ],
      };
    }
    // LVL 2 SHIFTER (x2)
    if (id === 'shift2') {
      return {
        goal: 'Wire in a Bit-Shifter (SHL <<1) to double 2 → 4.',
        rules: 'SHL <<1 shifts bits left by 1 (multiplies by 2).',
        inputs: ['A'],
        palette: ['SHL1', 'SHL2', 'NOT'],
        allowAsm: false,
        rows: [
          { a: 1, want: 2, label: '1 → 2' },
          { a: 2, want: 4, label: '2 → 4' },
          { a: 4, want: 8, label: '4 → 8' },
        ],
      };
    }
    // LVL 3 SHIFTER A (4->8) & SHIFTER B (8->16)
    if (id === 'shift3a' || id === 'shift3b') {
      const inV = id === 'shift3a' ? 4 : 8;
      return {
        goal: `Wire SHL <<1 (or use Assembler LSL R0, R0, #1) to shift ${inV} → ${inV * 2}.`,
        rules: 'Solve with Gate Schematic OR switch to ⚙️ Assembler Instructions.',
        inputs: ['A'],
        palette: ['SHL1', 'SHL2', 'NOT'],
        allowAsm: true,
        asmPalette: ['LSL1', 'LSL2', 'LSL3'],
        rows: [
          { a: inV / 2, want: inV, label: `${inV / 2} → ${inV}` },
          { a: inV, want: inV * 2, label: `${inV} → ${inV * 2}` },
        ],
      };
    }
    // LVL 3 ARC CATAPULT (Filter 16 -> Dock)
    if (type === 'catapult') {
      return {
        goal: 'Wire FILTER ==16 so the Catapult flings Cyan 16 blocks and rejects wrong blocks.',
        rules: 'Without a FILTER gate, wrong blocks jam the launcher!',
        inputs: ['A'],
        palette: ['FLT16', 'FLT32', 'SHL1'],
        allowAsm: true,
        asmPalette: ['FLT16', 'FLT32', 'LSL1'],
        needsFilter: true,
        rows: [
          { a: 16, want: 16, label: '16 (Cyan)' },
          { a: 4,  want: REJECT_VAL, label: '4 (WRONG BLOCK)', isJunk: true },
        ],
      };
    }
    // LVL 4 BUS SHIFTER (8 -> 16 -> 32) & LVL 5 TURBO SHIFTER (16 -> 32 -> 64)
    if (id === 'shift4' || id === 'shift5') {
      const inV = id === 'shift4' ? 8 : 16;
      return {
        goal: `Chain 2× SHL <<1 (or SHL <<2 / Assembler LSL #2) to shift ${inV} → ${inV * 2} → ${inV * 4}.`,
        rules: 'Two left-shifts (<<1 then <<1) equal <<2 (×4).',
        inputs: ['A'],
        palette: ['SHL1', 'SHL2', 'SHL3'],
        allowAsm: true,
        asmPalette: ['LSL1', 'LSL2', 'LSL3'],
        rows: [
          { a: inV, want: inV * 4, label: `${inV} → ${inV * 4}` },
          { a: inV / 2, want: inV * 2, label: `${inV / 2} → ${inV * 2}` },
        ],
      };
    }
    // LVL 4 2:1 MULTIPLEXER (16 -> 128) with Filter
    if (id === 'mux4') {
      return {
        goal: 'Wire FILTER ==16 → SHL <<3 (or Assembler) to route 16 → 128 and block junk!',
        rules: 'Large machines need a FILTER gate first so wrong blocks do not jam the bus.',
        inputs: ['A'],
        palette: ['FLT16', 'SHL3', 'SHL2', 'SHL1'],
        allowAsm: true,
        asmPalette: ['FLT16', 'LSL3', 'LSL2', 'LSL1'],
        needsFilter: true,
        rows: [
          { a: 16, want: 128, label: '16 → 128' },
          { a: 0,  want: REJECT_VAL, label: '0 (JUNK BLOCK)', isJunk: true },
        ],
      };
    }
    // LVL 5 ARC LOOP FEEDER & LVL 11 SKY SHIFTER (32 -> 64) with Filter
    if (type === 'loop' || id === 'shift11') {
      return {
        goal: 'Wire FILTER ==32 → SHL <<1 (or Assembler) to shift 32 → 64 and reject bad blocks.',
        rules: 'Filter out non-32 blocks before shifting left ×2.',
        inputs: ['A'],
        palette: ['FLT32', 'FLT64', 'SHL1', 'SHL2'],
        allowAsm: true,
        asmPalette: ['FLT32', 'FLT64', 'LSL1', 'LSL2'],
        needsFilter: true,
        rows: [
          { a: 32, want: 64, label: '32 → 64' },
          { a: 0,  want: REJECT_VAL, label: '0 (JUNK BLOCK)', isJunk: true },
        ],
      };
    }
    // LVL 7 VECTOR BYTE MUX (64 -> 255, single-lane) with Filter
    if (id === 'mux7') {
      return {
        goal: 'Wire FILTER ==64 → PACK 255 (or Assembler) so only Red 64 packs into Rainbow 255.',
        rules: 'Without FILTER ==64, wrong blocks slip in and jam the packer!',
        inputs: ['A'],
        palette: ['FLT64', 'FLT32', 'PACK255_1', 'SHL1'],
        allowAsm: true,
        asmPalette: ['FLT64', 'FLT32', 'PACK255', 'LSL1'],
        needsFilter: true,
        rows: [
          { a: 64, want: 255, label: '64 → 255 Byte' },
          { a: 16, want: REJECT_VAL, label: '16 (WRONG BLOCK)', isJunk: true },
        ],
      };
    }
    // LVL 8 4-LANE SIMD MUX (4x 64 -> 4096) with Filter
    if (type === 'simd') {
      return {
        goal: 'Wire FILTER ==64 → SIMD ×64 (or Assembler VSHL #6) to pack 4×64 → 4096!',
        rules: 'Filter non-64 blocks first, then apply the 4-lane SIMD vector shift.',
        inputs: ['A'],
        palette: ['FLT64', 'FLT255', 'SIMD4096', 'SHL3'],
        allowAsm: true,
        asmPalette: ['FLT64', 'VSHL6', 'LSL3', 'PACK255'],
        needsFilter: true,
        rows: [
          { a: 64, want: 4096, label: '4× 64 → 4096' },
          { a: 0,  want: REJECT_VAL, label: '0 (JUNK BLOCK)', isJunk: true },
        ],
      };
    }
    // LVL 8 1024 FORGE (32 + 64 -> 1024) with Filter
    if (id === 'kb8') {
      return {
        goal: 'Wire FILTER 32+64 → PACK 1KB (or Assembler) to forge 32 + 64 → 1024.',
        rules: 'Require exact 32 + 64 inputs so stray blocks do not break the forge.',
        inputs: ['A', 'B'],
        palette: ['FLT32_64', 'FLT255_2', 'PACK1KB', 'PACK255'],
        allowAsm: true,
        asmPalette: ['FLT32_64', 'PACK1KB', 'PACK255'],
        needsFilter: true,
        rows: [
          { a: 32, b: 64, want: 1024, label: '32 + 64 → 1KB' },
          { a: 0,  b: 64, want: REJECT_VAL, label: '0 + 64 (JUNK)', isJunk: true },
        ],
      };
    }
    // LVL 6, 7, 11, 12, 13 KB FORGES (255 + 255 -> 1024) with Filter
    if (type === 'kb') {
      return {
        goal: 'Wire FILTER 255+255 → PACK 1KB (or Assembler) to forge 255 + 255 → 1KB.',
        rules: 'Missing input filter lets wrong blocks jam the 1KB Forge!',
        inputs: ['A', 'B'],
        palette: ['FLT255_2', 'FLT64_2', 'PACK1KB', 'PACK255'],
        allowAsm: true,
        asmPalette: ['FLT255_2', 'FLT64_2', 'PACK1KB', 'PACK255'],
        needsFilter: true,
        rows: [
          { a: 255, b: 255, want: 1024, label: '255 + 255 → 1KB' },
          { a: 64,  b: 255, want: REJECT_VAL, label: '64 + 255 (WRONG)', isJunk: true },
        ],
      };
    }
    // Default / MUX BYTE PACKERS (mux5, mux6, mux11, mux12, mux13: 64 + 64 -> 255) with Filter
    return {
      goal: 'Wire FILTER 64+64 → PACK 255 (or Assembler) to pack 64 + 64 → 255 Byte.',
      rules: 'Wire FILTER 64+64 first so wrong blocks are rejected instead of breaking the packer!',
      inputs: ['A', 'B'],
      palette: ['FLT64_2', 'FLT255_2', 'PACK255', 'PACK1KB'],
      allowAsm: true,
      asmPalette: ['FLT64_2', 'PACK255', 'PACK1KB', 'LSL1'],
      needsFilter: true,
      rows: [
        { a: 64, b: 64, want: 255, label: '64 + 64 → 255' },
        { a: 0,  b: 64, want: REJECT_VAL, label: '0 + 64 (JUNK)', isJunk: true },
      ],
    };
  }

  let activeRepairMachine = null;
  let activeRepairSpec = null;
  let repairMode = 'gate'; // 'gate' | 'asm'
  let repairNodes = [];    // [{ id, kind, x, y, inA, inB }]
  let repairOutSrc = null; // 'A' | 'B' | node.id | null
  let repairAsmLines = []; // array of asm keys
  let repairSelectedRow = 0;
  let repairSolvedLock = false;
  let repairDragNode = null;
  let repairDragOff = { x: 0, y: 0 };
  let repairWireFrom = null; // source id ('A', 'B', or node.id)
  let repairWireCur = null;  // { x, y }
  let repairNextId = 1;

  let nearFaultMachine = null;
  let logicStreak = 0;
  let logicDriftClock = 0;
  let logicGraceTimer = 28;

  function isLogicFault(m) {
    if (!m || !m.unlocked || !m.malfunction) return false;
    if (m.type === 'simd') return true;
    if (m.malfunctionReason === 'assembly' || m.malfunctionReason === 'overheat' || m.malfunctionReason === 'sabotage' || m.malfunctionReason === 'drift') return true;
    return (m.outItems ? m.outItems.length : 0) < 4;
  }

  function evalSchematicForRow(row) {
    const spec = activeRepairSpec;
    if (!spec) return null;
    if (repairMode === 'asm') {
      if (repairAsmLines.length === 0) return null;
      const st = { r0: row.a, r1: row.b, t0: 0, sp: 1024, savedRa: false, restoredRa: false, returned: false, rejected: false, hasFilter: false };
      for (const k of repairAsmLines) {
        const def = ASM_DEFS[k];
        if (!def) continue;
        if (def.isFilter) st.hasFilter = true;
        def.run(st);
        if (st.rejected) return REJECT_VAL;
        if (st.r0 === JAM_VAL) return JAM_VAL;
      }
      if (spec.requiresAbiFrame && !st.returned) return JAM_VAL;
      if (row.isJunk && !st.hasFilter) return JAM_VAL;
      return st.r0;
    }

    if (!repairOutSrc) return null;
    const nodeMap = new Map(repairNodes.map((n) => [n.id, n]));
    const memo = new Map();
    const visiting = new Set();

    function evalSrc(srcId) {
      if (!srcId) return null;
      if (srcId === 'A') return row.a;
      if (srcId === 'B') return row.b;
      if (memo.has(srcId)) return memo.get(srcId);
      if (visiting.has(srcId)) return null;
      const node = nodeMap.get(srcId);
      if (!node) return null;
      visiting.add(srcId);
      const def = CHIP_DEFS[node.kind];
      let val = null;
      if (def) {
        const va = evalSrc(node.inA);
        const vb = def.arity === 2 ? evalSrc(node.inB) : undefined;
        if (va === REJECT_VAL || vb === REJECT_VAL) {
          val = REJECT_VAL;
        } else if (va === JAM_VAL || vb === JAM_VAL) {
          val = JAM_VAL;
        } else if (va === null || (def.arity === 2 && vb === null)) {
          val = null;
        } else if (def.isFilter) {
          val = def.accept(va, vb) ? va : REJECT_VAL;
        } else {
          // For 2-input op fed by a 2-input filter on inA, pass original row.b if inB is 'B'
          val = def.arity === 2 ? def.eval(va, vb) : def.eval(va);
        }
      }
      visiting.delete(srcId);
      memo.set(srcId, val);
      return val;
    }

    const res = evalSrc(repairOutSrc);
    // Check if junk row slipped past without a filter chip
    const hasFilterChip = repairNodes.some((n) => CHIP_DEFS[n.kind] && CHIP_DEFS[n.kind].isFilter);
    if (row.isJunk && res !== null && res !== REJECT_VAL && !hasFilterChip) {
      return JAM_VAL;
    }
    return res;
  }

  function getPinPos(kind, id) {
    const spec = activeRepairSpec;
    const twoIn = spec && spec.inputs.length === 2;
    if (kind === 'src') {
      if (id === 'A') return { x: 112, y: twoIn ? 66 : 108 };
      if (id === 'B') return { x: 112, y: 152 };
      const n = repairNodes.find((x) => x.id === id);
      if (n) return { x: n.x + 116, y: n.y + 24 };
    }
    if (kind === 'dst') {
      if (id === 'OUT') return { x: 558, y: 108 };
      const [nid, port] = id.split(':');
      const n = repairNodes.find((x) => x.id === nid);
      if (n) {
        const def = CHIP_DEFS[n.kind];
        if (def && def.arity === 2) {
          return { x: n.x, y: port === 'B' ? n.y + 34 : n.y + 14 };
        }
        return { x: n.x, y: n.y + 24 };
      }
    }
    return { x: 340, y: 108 };
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  }

  function drawOrthWire(x1, y1, x2, y2, color) {
    const midX = Math.round((x1 + x2) * 0.5);
    return svgEl('path', {
      d: `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`,
      fill: 'none',
      stroke: color,
      'stroke-width': 2.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
  }

  function renderRepairWorkbench() {
    const spec = activeRepairSpec;
    if (!spec) return;
    const rows = spec.rows;
    const selRow = rows[Math.min(repairSelectedRow, rows.length - 1)] || rows[0];

    // Evaluate all rows
    let passCount = 0;
    let sawJunkJam = false;
    const evals = rows.map((r) => {
      const got = evalSchematicForRow(r);
      const ok = (got === r.want);
      if (ok) passCount++;
      if (r.isJunk && got === JAM_VAL) sawJunkJam = true;
      return { r, got, ok };
    });

    if (repairPassBadgeEl) {
      const nCount = repairMode === 'asm' ? `${repairAsmLines.length} instr` : `${repairNodes.length} chips`;
      repairPassBadgeEl.textContent = `${nCount} · ${passCount}/${rows.length} PASS`;
      repairPassBadgeEl.classList.toggle('is-pass', passCount === rows.length && rows.length > 0);
    }

    // Render Block Operations Table
    if (repairOpsBodyEl) {
      repairOpsBodyEl.replaceChildren();
      evals.forEach(({ r, got, ok }, idx) => {
        const tr = document.createElement('tr');
        if (idx === repairSelectedRow) tr.classList.add('is-selected');
        tr.addEventListener('click', () => {
          repairSelectedRow = idx;
          renderRepairWorkbench();
        });
        const tdIn = document.createElement('td');
        tdIn.textContent = r.label || (spec.inputs.length === 2 ? `${r.a} + ${r.b}` : String(r.a));
        const tdWant = document.createElement('td');
        tdWant.textContent = fmtBlockVal(r.want);
        const tdGot = document.createElement('td');
        tdGot.textContent = fmtBlockVal(got);
        tdGot.className = ok ? 'is-pass' : (got !== null ? 'is-fail' : '');
        const tdRow = document.createElement('td');
        tdRow.textContent = ok ? '✓' : '✗';
        tdRow.className = ok ? 'is-pass' : 'is-fail';
        tr.append(tdIn, tdWant, tdGot, tdRow);
        repairOpsBodyEl.appendChild(tr);
      });
    }

    // Render Assembler program view if in ASM mode
    if (repairMode === 'asm' && repairAsmProgEl) {
      repairAsmProgEl.replaceChildren();
      if (repairAsmLines.length === 0) {
        const emp = document.createElement('div');
        emp.className = 'repair-asm-empty';
        emp.textContent = '; Click instruction pills below to assemble the repair routine...';
        repairAsmProgEl.appendChild(emp);
      } else {
        repairAsmLines.forEach((k, idx) => {
          const def = ASM_DEFS[k];
          const line = document.createElement('div');
          line.className = 'repair-asm-line';
          const code = document.createElement('span');
          code.textContent = `${idx + 1}. ${def ? def.text : k}`;
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'hud-btn';
          rm.textContent = '×';
          rm.addEventListener('click', () => {
            repairAsmLines.splice(idx, 1);
            renderRepairWorkbench();
          });
          line.append(code, rm);
          repairAsmProgEl.appendChild(line);
        });
      }
    }

    // Render SVG Schematic
    if (repairMode === 'gate' && repairSvgEl) {
      repairSvgEl.replaceChildren();
      const twoIn = spec.inputs.length === 2;
      const selOut = evalSchematicForRow(selRow);
      const selOk = (selOut === selRow.want);

      // Wires first
      repairNodes.forEach((n) => {
        const def = CHIP_DEFS[n.kind];
        if (n.inA) {
          const p1 = getPinPos('src', n.inA);
          const p2 = getPinPos('dst', `${n.id}:A`);
          repairSvgEl.appendChild(drawOrthWire(p1.x, p1.y, p2.x, p2.y, '#22c55e'));
        }
        if (def && def.arity === 2 && n.inB) {
          const p1 = getPinPos('src', n.inB);
          const p2 = getPinPos('dst', `${n.id}:B`);
          repairSvgEl.appendChild(drawOrthWire(p1.x, p1.y, p2.x, p2.y, '#22c55e'));
        }
      });
      if (repairOutSrc) {
        const p1 = getPinPos('src', repairOutSrc);
        const p2 = getPinPos('dst', 'OUT');
        const col = selOut === JAM_VAL ? '#ef4444' : selOut === REJECT_VAL ? '#38bdf8' : '#22c55e';
        repairSvgEl.appendChild(drawOrthWire(p1.x, p1.y, p2.x, p2.y, col));
      }
      if (repairWireFrom && repairWireCur) {
        const p1 = getPinPos('src', repairWireFrom);
        repairSvgEl.appendChild(drawOrthWire(p1.x, p1.y, repairWireCur.x, repairWireCur.y, '#facc15'));
      }

      // Input pin boxes (A, optional B)
      const drawInputBox = (label, val, yTop) => {
        const g = svgEl('g');
        const stroke = selRow.isJunk ? '#f97316' : '#22c55e';
        g.appendChild(svgEl('rect', { x: 24, y: yTop, width: 88, height: 48, rx: 6, fill: '#0f1d2e', stroke, 'stroke-width': 2 }));
        const t1 = svgEl('text', { x: 34, y: yTop + 19, fill: '#94a3b8', 'font-size': 12, 'font-family': 'monospace', 'font-weight': 'bold' });
        t1.textContent = label;
        const t2 = svgEl('text', { x: 34, y: yTop + 39, fill: '#f8fafc', 'font-size': 15, 'font-family': 'monospace', 'font-weight': 'bold' });
        t2.textContent = fmtBlockVal(val);
        const pin = svgEl('circle', { cx: 112, cy: yTop + 24, r: 6, fill: stroke, stroke: '#0f172a', 'stroke-width': 2, cursor: 'crosshair' });
        pin.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
          repairWireFrom = label;
          repairWireCur = getPinPos('src', label);
          renderRepairWorkbench();
        });
        g.append(t1, t2, pin);
        repairSvgEl.appendChild(g);
      };
      drawInputBox('A', selRow.a, twoIn ? 42 : 84);
      if (twoIn) drawInputBox('B', selRow.b, 128);

      // Output pin box
      const outG = svgEl('g');
      const outStroke = selOk ? '#22c55e' : (selOut === JAM_VAL ? '#ef4444' : '#64748b');
      outG.appendChild(svgEl('rect', { x: 558, y: 84, width: 102, height: 48, rx: 6, fill: '#0f1d2e', stroke: outStroke, 'stroke-width': 2 }));
      const ot1 = svgEl('text', { x: 568, y: 103, fill: '#94a3b8', 'font-size': 11, 'font-family': 'monospace', 'font-weight': 'bold' });
      ot1.textContent = `Out (${passCount}/${rows.length})`;
      const ot2 = svgEl('text', { x: 568, y: 123, fill: selOk ? '#4ade80' : (selOut === JAM_VAL ? '#f87171' : '#e2e8f0'), 'font-size': 14, 'font-family': 'monospace', 'font-weight': 'bold' });
      ot2.textContent = fmtBlockVal(selOut);
      const outPin = svgEl('circle', { cx: 558, cy: 108, r: 6, fill: outStroke, stroke: '#0f172a', 'stroke-width': 2 });
      outPin.addEventListener('pointerup', (ev) => {
        if (repairWireFrom) {
          ev.stopPropagation();
          repairOutSrc = repairWireFrom;
          repairWireFrom = null;
          repairWireCur = null;
          renderRepairWorkbench();
        }
      });
      outG.append(ot1, ot2, outPin);
      repairSvgEl.appendChild(outG);

      // Placed Gate / Filter / Packer Chips
      repairNodes.forEach((n) => {
        const def = CHIP_DEFS[n.kind] || { label: n.kind, arity: 1, isFilter: false };
        const g = svgEl('g', { cursor: 'grab' });
        const stroke = def.isFilter ? '#38bdf8' : '#a855f7';
        const fill = def.isFilter ? '#0c2338' : '#1e1633';
        g.appendChild(svgEl('rect', { x: n.x, y: n.y, width: 116, height: 48, rx: 10, fill, stroke, 'stroke-width': 2.2 }));
        const lbl = svgEl('text', { x: n.x + 58, y: n.y + 29, fill: '#f8fafc', 'font-size': 12.5, 'font-family': 'monospace', 'font-weight': 'bold', 'text-anchor': 'middle' });
        lbl.textContent = def.label;
        g.appendChild(lbl);

        // Input pin(s)
        const addInPin = (port, py) => {
          const p = svgEl('circle', { cx: n.x, cy: py, r: 5.5, fill: '#1e293b', stroke: '#cbd5e1', 'stroke-width': 2 });
          p.addEventListener('pointerup', (ev) => {
            if (repairWireFrom && repairWireFrom !== n.id) {
              ev.stopPropagation();
              if (port === 'B') n.inB = repairWireFrom;
              else n.inA = repairWireFrom;
              repairWireFrom = null;
              repairWireCur = null;
              renderRepairWorkbench();
            }
          });
          g.appendChild(p);
        };
        if (def.arity === 2) {
          addInPin('A', n.y + 14);
          addInPin('B', n.y + 34);
        } else {
          addInPin('A', n.y + 24);
        }

        // Output pin
        const op = svgEl('circle', { cx: n.x + 116, cy: n.y + 24, r: 5.5, fill: '#22c55e', stroke: '#0f172a', 'stroke-width': 2, cursor: 'crosshair' });
        op.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
          repairWireFrom = n.id;
          repairWireCur = getPinPos('src', n.id);
          renderRepairWorkbench();
        });
        g.appendChild(op);

        // Drag chip to move
        g.addEventListener('pointerdown', (ev) => {
          if (ev.target === op) return;
          const pt = repairSvgPoint(ev);
          repairDragNode = n;
          repairDragOff = { x: pt.x - n.x, y: pt.y - n.y };
        });
        // Double-click to remove chip
        g.addEventListener('dblclick', () => {
          removeRepairNode(n.id);
        });
        repairSvgEl.appendChild(g);
      });
    }

    // Feedback & auto-complete when all Block Operations pass!
    if (repairFeedbackEl) {
      if (passCount === rows.length && rows.length > 0) {
        repairFeedbackEl.textContent = '✓ ALL BLOCK OPERATIONS PASS — RESTORING MACHINE...';
        repairFeedbackEl.className = 'repair-feedback is-ok';
        repairFeedbackEl.hidden = false;
        if (!repairSolvedLock) {
          repairSolvedLock = true;
          setTimeout(() => {
            if (activeRepairMachine) completeLogicRepair(activeRepairMachine);
          }, 420);
        }
      } else if (sawJunkJam) {
        repairFeedbackEl.textContent = '💥 Wrong block accepted & jammed the machine! Wire a blue FILTER gate in front to reject bad blocks.';
        repairFeedbackEl.className = 'repair-feedback';
        repairFeedbackEl.hidden = false;
      } else {
        repairFeedbackEl.hidden = true;
      }
    }
  }

  function repairSvgPoint(ev) {
    const rect = repairSvgEl.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 680,
      y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 215,
    };
  }

  function addRepairChip(kind) {
    const def = CHIP_DEFS[kind];
    if (!def || !activeRepairSpec) return;
    if (repairNodes.length >= 4) return;
    const prev = repairNodes[repairNodes.length - 1] || null;
    const twoIn = activeRepairSpec.inputs.length === 2;
    const xPos = prev ? Math.min(410, prev.x + 150) : 200;
    const node = {
      id: `n${repairNextId++}`,
      kind,
      x: xPos,
      y: 84,
      inA: prev ? prev.id : 'A',
      inB: def.arity === 2 ? (twoIn ? 'B' : 'A') : null,
    };
    repairNodes.push(node);
    repairOutSrc = node.id;
    renderRepairWorkbench();
  }

  function removeRepairNode(id) {
    const idx = repairNodes.findIndex((n) => n.id === id);
    if (idx < 0) return;
    repairNodes.splice(idx, 1);
    repairNodes.forEach((n) => {
      if (n.inA === id) n.inA = 'A';
      if (n.inB === id) n.inB = 'B';
    });
    if (repairOutSrc === id) {
      repairOutSrc = repairNodes.length ? repairNodes[repairNodes.length - 1].id : null;
    }
    renderRepairWorkbench();
  }

  function closeLogicRepairModal() {
    activeUpgradeCallback = null;
    activeRepairMachine = null;
    activeRepairSpec = null;
    repairSolvedLock = false;
    repairDragNode = null;
    repairWireFrom = null;
    if (repairBackdrop) repairBackdrop.classList.remove('open');
  }

  function completeLogicRepair(m) {
    if (!m) return;
    if (typeof activeUpgradeCallback === 'function') {
      const cb = activeUpgradeCallback;
      activeUpgradeCallback = null;
      cb();
      closeLogicRepairModal();
      return;
    }
    const wasAssembly = m.malfunctionReason === 'assembly';
    const wasClog = m.malfunctionReason === 'clog';
    m._localFaultLockUntil = 0;
    // If clearing a clog/jam via Logic Repair (e.g. SIMD), vent overflow blocks so it doesn't immediately re-jam
    if (wasClog && Array.isArray(m.outItems)) {
      const effMax = (typeof getMachineMaxOut === 'function') ? getMachineMaxOut(m) : (m.maxOut || 16);
      const targetLen = Math.max(0, effMax - 4);
      while (m.outItems.length > targetLen) {
        const rem = m.outItems.pop();
        if (rem && rem.mesh) scene.remove(rem.mesh);
      }
    }
    setMachineMalfunction(m, false);
    sfxGateOk(m.pos);
    logicStreak += 1;
    logicGraceTimer = 35;
    logicDriftClock = 0;

    const repairLv = (personalBank && personalBank.robot) ? (personalBank.robot.repair || 0) : 0;
    const basePay = 650 + ((m.islandId || 0) + 1) * 480;
    const repairMult = 1 + repairLv * 0.25;
    const streakBonus = Math.min(logicStreak, 8) * 80;
    const tip = Math.round(basePay * repairMult) + streakBonus;
    if (typeof addPersonalPiggy === 'function') {
      addPersonalPiggy(tip, 'repair');
    }
    spawnFloatText(
      new THREE.Vector3(m.pos.x, (m.pos.y || 0) + 3.0, m.pos.z),
      wasAssembly ? `✓ MACHINE ASSEMBLED & ONLINE! (+🐷 $${tip.toLocaleString()})` : `✓ CIRCUIT FIXED! (+🐷 $${tip.toLocaleString()} · Streak ×${logicStreak})`,
      '#34d399'
    );
    if (dronePenalty && dronePenalty.active && dronePenalty.minTimeLeft <= 0 && typeof releaseDronePenalty === 'function') {
      releaseDronePenalty('Repaired a malfunctioning machine!');
    }
    if (coop.room && coop.connected) {
      coopSend({ kind: 'machine_repair', id: m.id, mtype: m.type });
    }
    closeLogicRepairModal();
  }

  function setRepairMode(mode) {
    repairMode = mode;
    if (repairSchematicWrap) repairSchematicWrap.hidden = (mode !== 'gate');
    if (repairAsmWrap) repairAsmWrap.hidden = (mode !== 'asm');
    if (btnRepairModeGate) btnRepairModeGate.classList.toggle('accent', mode === 'gate');
    if (btnRepairModeAsm) btnRepairModeAsm.classList.toggle('accent', mode === 'asm');
    renderRepairWorkbench();
  }

  var activeUpgradeCallback = null;
  function openLogicRepairModal(m, opts = null) {
    if (!window._bitFactoryReady) return;
    const isUpgradeAsm = !!(opts && opts.isUpgrade);
    if (!m || (!isUpgradeAsm && !isLogicFault(m)) || !repairBackdrop) return;
    activeUpgradeCallback = (opts && typeof opts.onComplete === 'function') ? opts.onComplete : null;
    activeRepairMachine = m;
    activeRepairSpec = getMachineRepairSpec(m);
    repairNodes = [];
    repairOutSrc = null;
    repairAsmLines = [];
    repairSelectedRow = 0;
    repairSolvedLock = false;
    repairMode = 'gate';

    const spec = activeRepairSpec;
    if (repairTitleEl) {
      const mName = (m.label && m.label.tNode && m.label.tNode.textContent) || m.title || m.id.toUpperCase();
      const reasonTag = isUpgradeAsm
        ? '⬆️ UPGRADE ASSEMBLY'
        : m.malfunctionReason === 'assembly'
          ? '🔧 MACHINE ASSEMBLY'
          : m.malfunctionReason === 'sabotage'
            ? '🕵️ SABOTAGE'
            : m.malfunctionReason === 'overheat'
              ? '🔥 OVERHEAT'
              : '⚡ LOGIC FAULT';
      repairTitleEl.textContent = `${reasonTag} · ${mName}`;
    }
    if (repairPromptEl) repairPromptEl.textContent = `Goal: ${spec.goal}`;
    if (repairRulesEl) repairRulesEl.textContent = spec.rules || '';
    if (repairModeBarEl) repairModeBarEl.hidden = !spec.allowAsm || !!spec.asmOnly;

    // Build Gate/Chip Palette
    if (repairPaletteEl) {
      repairPaletteEl.replaceChildren();
      spec.palette.forEach((k) => {
        const def = CHIP_DEFS[k];
        if (!def) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'repair-chip-btn' + (def.isFilter ? ' is-filter' : '');
        btn.textContent = `+ ${def.label}`;
        btn.addEventListener('click', () => addRepairChip(k));
        repairPaletteEl.appendChild(btn);
      });
    }

    // Build Assembler Palette (if allowed)
    if (repairAsmPaletteEl) {
      repairAsmPaletteEl.replaceChildren();
      (spec.asmPalette || []).forEach((k) => {
        const def = ASM_DEFS[k];
        if (!def) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'repair-chip-btn ' + (def.isFilter ? 'is-filter' : 'is-asm');
        btn.textContent = `+ ${def.text}`;
        btn.title = def.desc;
        btn.addEventListener('click', () => {
          if (repairAsmLines.length < 6) {
            repairAsmLines.push(k);
            renderRepairWorkbench();
          }
        });
        repairAsmPaletteEl.appendChild(btn);
      });
    }

    setRepairMode(spec.defaultMode === 'asm' ? 'asm' : 'gate');
    repairBackdrop.classList.add('open');
  }

  if (repairSvgEl) {
    repairSvgEl.addEventListener('pointermove', (ev) => {
      if (repairDragNode) {
        const pt = repairSvgPoint(ev);
        repairDragNode.x = Math.max(132, Math.min(430, Math.round(pt.x - repairDragOff.x)));
        repairDragNode.y = Math.max(16, Math.min(155, Math.round(pt.y - repairDragOff.y)));
        renderRepairWorkbench();
      } else if (repairWireFrom) {
        repairWireCur = repairSvgPoint(ev);
        renderRepairWorkbench();
      }
    });
    window.addEventListener('pointerup', () => {
      if (repairDragNode) repairDragNode = null;
      if (repairWireFrom) {
        repairWireFrom = null;
        repairWireCur = null;
        renderRepairWorkbench();
      }
    });
  }

  if (btnRepairModeGate) btnRepairModeGate.addEventListener('click', () => setRepairMode('gate'));
  if (btnRepairModeAsm) btnRepairModeAsm.addEventListener('click', () => setRepairMode('asm'));
  if (btnRepairUndo) {
    btnRepairUndo.addEventListener('click', () => {
      if (repairMode === 'asm') {
        repairAsmLines.pop();
        renderRepairWorkbench();
      } else if (repairNodes.length > 0) {
        removeRepairNode(repairNodes[repairNodes.length - 1].id);
      }
    });
  }
  if (btnRepairClear) {
    btnRepairClear.addEventListener('click', () => {
      repairNodes = [];
      repairOutSrc = null;
      repairAsmLines = [];
      renderRepairWorkbench();
    });
  }

  function updateLogicRepairAndDrift(dt) {
    let best = null;
    let bestD = 3.85;
    if (player && player.pos && !buildMode.active) {
      for (let i = 0; i < machines.length; i++) {
        const m = machines[i];
        if (!isLogicFault(m)) continue;
        const maxRange = m.type === 'simd' ? 5.6 : 3.85;
        const d = dist2D(player.pos, m.pos);
        if (d < maxRange && d < bestD + (m.type === 'simd' ? 2.0 : 0) && Math.abs((player.pos.y || 0) - (m.pos.y || 0)) < 3.5) {
          bestD = d;
          best = m;
        }
      }
    }
    nearFaultMachine = best;
    if (btnRepairFault) {
      const modalOpen = !!(repairBackdrop && repairBackdrop.classList.contains('open'));
      btnRepairFault.hidden = !best || modalOpen;
      if (best && !modalOpen) {
        btnRepairFault.textContent = best.malfunctionReason === 'assembly'
          ? '🔧 ASSEMBLE MACHINE [R]'
          : best.malfunctionReason === 'drift'
            ? '⚡ CALIBRATE CIRCUIT [R]'
            : '🔧 CIRCUIT REPAIR [R]';
      }
    }

    const anyModalOpen = !!(
      (repairBackdrop && repairBackdrop.classList.contains('open')) ||
      (equipBackdrop && equipBackdrop.classList.contains('open')) ||
      (meetingBackdrop && meetingBackdrop.classList.contains('open'))
    );
    if (anyModalOpen || buildMode.active) return;

    if (logicGraceTimer > 0) {
      logicGraceTimer = Math.max(0, logicGraceTimer - dt);
      return;
    }

    const curIsl = typeof state !== 'undefined' ? state.curIslandId : 0;
    const islandMachines = machines.filter((m) => m.unlocked && m.islandId === curIsl && m.type !== 'catapult' && m.type !== 'loop');
    if (islandMachines.length === 0) return;
    if (islandMachines.some((m) => isLogicFault(m))) return;

    const targetInterval = Math.max(42, 62 - (curIsl || 0) * 1.6);
    logicDriftClock += dt;
    if (logicDriftClock >= targetInterval) {
      logicDriftClock = 0;
      const pick = islandMachines[Math.floor(Math.random() * islandMachines.length)];
      if (pick && !pick.malfunction) {
        setMachineMalfunction(pick, true, 'drift');
        sfxGateZero(pick.pos);
        spawnFloatText(
          new THREE.Vector3(pick.pos.x, (pick.pos.y || 0) + 3.0, pick.pos.z),
          '⚡ LOGIC FAULT — Press [R] to rewire!',
          '#38bdf8'
        );
      }
    }
  }

  if (btnRepairFault) {
    btnRepairFault.addEventListener('click', () => {
      if (nearFaultMachine) openLogicRepairModal(nearFaultMachine);
    });
  }
  if (btnCloseRepair) {
    btnCloseRepair.addEventListener('click', closeLogicRepairModal);
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && repairBackdrop && repairBackdrop.classList.contains('open')) {
      closeLogicRepairModal();
      return;
    }
    if ((e.key === 'r' || e.key === 'R') && !e.repeat && !buildMode.active && nearFaultMachine && !(repairBackdrop && repairBackdrop.classList.contains('open'))) {
      openLogicRepairModal(nearFaultMachine);
    }
  });

  /* =========================================================================
     CONTINUOUS PRODUCTION ECONOMY & MACHINE FAULT DOWNTIME DRAIN
     (Running machines earn +$/s; broken/clogged/sabotaged machines drain -$/s)
     ========================================================================= */
  const flowPillEl = document.getElementById('flow-pill');
  let econCashFrac = 0;
  let econHudTimer = 0;
  let econWarnTimer = 0;
  let econIdleTimer = 0;
  let econLastShipCount = 0;

  function updateContinuousEconomy(dt) {
    // Pause drain while player is actively inside a modal
    const anyModalOpen = !!(
      (repairBackdrop && repairBackdrop.classList.contains('open')) ||
      (equipBackdrop && equipBackdrop.classList.contains('open')) ||
      (meetingBackdrop && meetingBackdrop.classList.contains('open'))
    );
    if (anyModalOpen) return;

    const faultedByIsland = new Set();
    let builtCount = 0;
    let faultedCount = 0;
    let activeCount = 0;
    let faultDrainPerSec = 0;
    let prodGainPerSec = 0;
    let firstFaulted = null;

    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (!m || !m.unlocked || m.type === 'catapult' || m.type === 'loop') continue;
      const isl = ISLANDS[m.islandId];
      if (!isl || !isl.unlocked) continue;
      builtCount++;
      if (m.malfunction) {
        faultedCount++;
        faultedByIsland.add(m.islandId);
        if (!firstFaulted) firstFaulted = m;
        const baseDrain = 75 + (m.islandId || 0) * 95;
        const reasonMult = m.malfunctionReason === 'sabotage' ? 1.5 : 1.0;
        faultDrainPerSec += baseDrain * reasonMult;
      }
    }

    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (!m || !m.unlocked || m.malfunction || m.type === 'catapult' || m.type === 'loop') continue;
      const isl = ISLANDS[m.islandId];
      if (!isl || !isl.unlocked) continue;
      const hasWork = (m.procTimer && m.procTimer > 0) ||
        (m.inQueue && m.inQueue.length > 0) ||
        m.slotA !== null || m.slotB !== null ||
        (m.outItems && m.outItems.length > 0);
      if (hasWork) {
        activeCount++;
        // If any machine on this island is faulted, that island's production dividend is halted
        if (!faultedByIsland.has(m.islandId)) {
          const spdMult = (typeof getMachineSpeedMult === 'function') ? getMachineSpeedMult(m) : 1.0;
          prodGainPerSec += (4 + (m.islandId || 0) * 6) * Math.min(2.2, spdMult);
        }
      }
    }

    const totalShippedNow = state && state.shippedByKind
      ? Object.values(state.shippedByKind).reduce((a, b) => a + (b || 0), 0)
      : 0;
    if (activeCount > 0 || totalShippedNow !== econLastShipCount) {
      econLastShipCount = totalShippedNow;
      econIdleTimer = 0;
    } else if (builtCount >= 3) {
      econIdleTimer += dt;
    }

    let idleDrainPerSec = 0;
    if (builtCount >= 3 && activeCount === 0 && faultedCount === 0 && econIdleTimer >= 22 && state.cash > 200) {
      idleDrainPerSec = builtCount * 4;
    }

    const netPerSec = prodGainPerSec - faultDrainPerSec - idleDrainPerSec;

    // Apply cash flow (in Co-Op, only host or solo mutates shared cash to prevent double-draining)
    const canMutateCash = !(coop.room && coop.connected) || coop.isHost;
    if (canMutateCash && netPerSec !== 0) {
      econCashFrac += netPerSec * dt;
      if (Math.abs(econCashFrac) >= 1) {
        const delta = Math.trunc(econCashFrac);
        econCashFrac -= delta;
        const floor = (builtCount === 0) ? 15 : 0;
        const nextCash = Math.max(floor, state.cash + delta);
        if (nextCash !== state.cash) {
          state.cash = nextCash;
          if (typeof cashEl !== 'undefined' && cashEl) {
            cashEl.textContent = Math.floor(state.cash).toLocaleString();
          }
        }
      }
    }

    // Periodic floating loss warning on faulted machines
    if (faultedCount > 0 && state.cash > 0) {
      econWarnTimer += dt;
      if (econWarnTimer >= 4.5 && firstFaulted) {
        econWarnTimer = 0;
        const loss5s = Math.round(faultDrainPerSec * 4.5);
        spawnFloatText(
          new THREE.Vector3(firstFaulted.pos.x, (firstFaulted.pos.y || 0) + 3.4, firstFaulted.pos.z),
          `💸 -$${loss5s.toLocaleString()} DOWNTIME LOSS! Fix [R]`,
          '#f87171'
        );
      }
    } else {
      econWarnTimer = 0;
    }

    // Refresh HUD flow pill every 0.25s
    econHudTimer += dt;
    if (econHudTimer >= 0.25 && flowPillEl) {
      econHudTimer = 0;
      const rounded = Math.round(netPerSec);
      flowPillEl.classList.remove('is-gain', 'is-loss', 'is-idle');
      if (faultedCount > 0 && rounded < 0) {
        flowPillEl.classList.add('is-loss');
        flowPillEl.textContent = `⚠ -$${Math.abs(rounded).toLocaleString()}/s · ${faultedCount} FAULT`;
      } else if (idleDrainPerSec > 0) {
        flowPillEl.classList.add('is-idle');
        flowPillEl.textContent = `⏸ -$${Math.round(idleDrainPerSec).toLocaleString()}/s · IDLE`;
      } else if (rounded > 0) {
        flowPillEl.classList.add('is-gain');
        flowPillEl.textContent = `⚡ +$${rounded.toLocaleString()}/s`;
      } else {
        flowPillEl.textContent = '⚡ $0/s';
      }
    }
  }


  // Restore persisted Drone Duty sentence across page reloads
  try {
    const rawDp = localStorage.getItem(DRONE_PENALTY_STORAGE_KEY);
    if (rawDp) {
      const savedDp = JSON.parse(rawDp);
      if (savedDp && savedDp.active) {
        setTimeout(() => startDronePenalty(savedDp.debt || 1200, savedDp), 350);
      }
    }
  } catch (_) {}



  /* =========================================================================
     CONTIGUOUS 8x8 MEMORY SECTORS, 8-PART SECTOR WIDGETS, CASCADE BLACKOUTS
     & 4-CLASS SKILL TREES (HIGH FANTASY, MAGIC, ROBOTS, CRO-MAGNON)
     ========================================================================= */
  const SLOP_TREE_KEY = 'bit_factory_slop_tree_v1';
  const SECTOR_WIDGET_KEY = 'bit_factory_sector_widgets_v1';

  const MEMORY_SECTORS = [
    { id: 0, hex: '0x00', range: 'LVL 1–8',  name: 'FACTORY ERA (BITS → MECH)',   color: 0x38bdf8, css: '#38bdf8', widget: 'SLOP-CORE 9000™',           payout: 1200,
      parts: ['Bit Shims', 'Carry Springs', 'Shifted Gears', 'ALU Paste', 'Mux Duct-Tape', 'Bus Grease', 'SIMD Slurry', 'Mech Bolts'] },
    { id: 1, hex: '0x01', range: 'LVL 9–16', name: 'AGRARIAN PREHISTORIC ERA',    color: 0x22c55e, css: '#22c55e', widget: 'PRIMEVAL HARVEST TOTEM',    payout: 28000,
      parts: ['Carrot Loom', 'Savanna Spud', 'Amber Sheaf', 'Jungle Yam', 'Lagoon Taro', 'Canopy Corn', 'Mesa Maize', 'Primeval Bean'] },
  ];

  // Map each sector's 8 islands
  MEMORY_SECTORS.forEach((sec) => {
    sec.islandIds = ISLANDS.filter((isl) => !isl.disabled && isl.sectorId === sec.id).map((isl) => isl.id);
    sec.endIslandId = sec.islandIds[sec.islandIds.length - 1];
    sec.widgetsBuilt = 0;
    sec.progress = 0;
    sec.down = false;
    sec.faultMachine = null;
    sec.faultIslandId = -1;
    sec.wasDown = false;
  });

  // Load persisted widget counts
  try {
    const rawW = localStorage.getItem(SECTOR_WIDGET_KEY);
    if (rawW) {
      const arr = JSON.parse(rawW);
      if (Array.isArray(arr)) MEMORY_SECTORS.forEach((s, i) => { s.widgetsBuilt = Number(arr[i]) || 0; });
    }
  } catch (_) {}

  function saveSectorWidgets() {
    if (skipSaveOnUnload) return;
    try { localStorage.setItem(SECTOR_WIDGET_KEY, JSON.stringify(MEMORY_SECTORS.map((s) => s.widgetsBuilt))); } catch (_) {}
  }

  // Build 3D Contiguous Memory Region Perimeter Frames + End-of-Sector Rotating Mega-Widget Pedestals
  const sectorFrames = [];
  const sectorPedestals = [];
  MEMORY_SECTORS.forEach((sec) => {
    const isls = sec.islandIds.map((id) => ISLANDS[id]).filter(Boolean);
    if (!isls.length) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, avgY = 0;
    isls.forEach((isl) => {
      minX = Math.min(minX, isl.cx - isl.w * 0.5 - 3.5);
      maxX = Math.max(maxX, isl.cx + isl.w * 0.5 + 3.5);
      minZ = Math.min(minZ, isl.cz - isl.d * 0.5 - 3.5);
      maxZ = Math.max(maxZ, isl.cz + isl.d * 0.5 + 3.5);
      avgY += (isl.y || 0);
    });
    avgY = Math.round(avgY / isls.length) - 0.6;
    sec.bounds = { minX, maxX, minZ, maxZ };

    // Neon Contiguous Memory Region Perimeter Frame
    const frameGroup = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: sec.color, transparent: true, opacity: 0.55 });
    const bw = maxX - minX, bd = maxZ - minZ;
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const barN = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.45, 0.9), mat); barN.position.set(cx, avgY, minZ);
    const barS = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.45, 0.9), mat); barS.position.set(cx, avgY, maxZ);
    const barW = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, bd), mat); barW.position.set(minX, avgY, cz);
    const barE = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, bd), mat); barE.position.set(maxX, avgY, cz);
    frameGroup.add(barN, barS, barW, barE);
    scene.add(frameGroup);
    sectorFrames.push({ sec, group: frameGroup, mat });

    // End-of-Sector Composite Mega-Widget Pedestal on Part 8/8
    const endIsl = ISLANDS[sec.endIslandId];
    if (endIsl) {
      const px = endIsl.cx + endIsl.w * 0.5 - 5.2;
      const pz = endIsl.cz + endIsl.d * 0.5 - 4.8;
      const py = endIsl.y || 0;
      const pg = new THREE.Group();
      pg.position.set(px, py, pz);
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(2.3, 2.7, 0.7, 8),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.65 })
      );
      base.position.y = 0.35;
      const spinner = new THREE.Group();
      spinner.position.y = 2.6;
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95, 0),
        new THREE.MeshStandardMaterial({ color: sec.color, emissive: sec.color, emissiveIntensity: 0.65, roughness: 0.2 })
      );
      spinner.add(core);
      const partOrbs = [];
      for (let p = 0; p < 8; p++) {
        const ang = (p / 8) * Math.PI * 2;
        const orb = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.42, 0.42),
          new THREE.MeshStandardMaterial({ color: sec.color, emissive: sec.color, emissiveIntensity: 0.45 })
        );
        orb.position.set(Math.cos(ang) * 1.65, Math.sin(ang * 2) * 0.35, Math.sin(ang) * 1.65);
        spinner.add(orb);
        partOrbs.push(orb);
      }
      pg.add(base, spinner);
      scene.add(pg);
      const lbl = createWorldLabel(
        new THREE.Vector3(px, py + 4.4, pz),
        `★ ${sec.hex} ${sec.widget}`,
        `Built: ${sec.widgetsBuilt} · 8-Part Sector Showcase`,
        'portal', sec.color
      );
      sectorPedestals.push({ sec, group: pg, spinner, core, partOrbs, lbl });
    }
  });

  function isSectorDownForIsland(islandId) {
    const isl = ISLANDS[islandId];
    if (!isl || isl.sectorId == null) return false;
    const sec = MEMORY_SECTORS[isl.sectorId];
    return !!(sec && sec.down);
  }

  const btnSectorMap = document.getElementById('btn-sector-map');
  const sectorDownBanner = document.getElementById('sector-down-banner');
  const sectorDownText = document.getElementById('sector-down-text');
  const btnSectorJumpFault = document.getElementById('btn-sector-jump-fault');
  const sectorBackdrop = document.getElementById('sector-backdrop');
  const btnCloseSector = document.getElementById('btn-close-sector');
  const sectorGridEl = document.getElementById('sector-grid');
  let activeFaultJumpIsland = -1;
  let activeFaultJumpPos = null;
  let sectorHudTick = 0;

  function updateSectorHealthAndWidgets(dt) {
    // 1. Scan all unlocked machines: ANY fault takes the ENTIRE 8-part sector DOWN!
    MEMORY_SECTORS.forEach((sec) => {
      sec.wasDown = sec.down;
      sec.down = false;
      sec.faultMachine = null;
      sec.faultIslandId = -1;
    });

    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (!m.unlocked || !m.malfunction) continue;
      const isl = ISLANDS[m.islandId];
      if (!isl || isl.sectorId == null) continue;
      const sec = MEMORY_SECTORS[isl.sectorId];
      if (sec && !sec.down) {
        sec.down = true;
        sec.faultMachine = m;
        sec.faultIslandId = m.islandId;
      }
    }

    const bonuses = getSlopBonuses();
    let firstDownSec = null;

    // 2. Update 3D perimeter frames, end-of-sector widget pedestals, and widget assembly
    MEMORY_SECTORS.forEach((sec, idx) => {
      if (sec.down && !firstDownSec) firstDownSec = sec;
      if (sec.wasDown && !sec.down) {
        addSlopXp(35, `Restored Sector ${sec.hex}`);
        const curIsl = ISLANDS[state.curIslandId] || ISLANDS[0];
        spawnFloatText(new THREE.Vector3(curIsl.cx, (curIsl.y || 0) + 3.2, curIsl.cz), `✅ SECTOR ${sec.hex} RESTORED! ALL 8 PARTS ONLINE!`, '#4ade80');
      } else if (!sec.wasDown && sec.down) {
        const curIsl = ISLANDS[state.curIslandId] || ISLANDS[0];
        spawnFloatText(new THREE.Vector3(curIsl.cx, (curIsl.y || 0) + 3.4, curIsl.cz), `🚨 SECTOR ${sec.hex} SEGFAULT! ALL 8 PARTS DOWN!`, '#ef4444');
      }

      const fr = sectorFrames[idx];
      if (fr) {
        if (sec.down) {
          const pulse = 0.45 + 0.5 * Math.abs(Math.sin(performance.now() * 0.009));
          fr.mat.color.setHex(0xef4444);
          fr.mat.opacity = pulse;
        } else {
          fr.mat.color.setHex(sec.color);
          fr.mat.opacity = 0.42;
        }
      }

      const ped = sectorPedestals[idx];
      if (ped) {
        ped.spinner.rotation.y += dt * (sec.down ? 0.15 : 1.45);
        ped.core.material.color.setHex(sec.down ? 0xef4444 : sec.color);
        ped.core.material.emissive.setHex(sec.down ? 0xef4444 : sec.color);
      }

      // Assemble Sector Mega-Widget from active unlocked parts (halted when sector is DOWN!)
      if (!sec.down) {
        let unlockedParts = 0;
        sec.islandIds.forEach((id) => { if (ISLANDS[id] && ISLANDS[id].unlocked) unlockedParts++; });
        if (unlockedParts > 0) {
          const rate = (unlockedParts / 8) * 0.075 * bonuses.speedMult;
          sec.progress += dt * rate;
          if (sec.progress >= 1.0) {
            sec.progress -= 1.0;
            sec.widgetsBuilt++;
            const pay = Math.round(sec.payout * (unlockedParts / 8) * bonuses.cashMult);
            state.cash += pay;
            state.totalEarned += pay;
            addSlopXp(Math.round(12 + unlockedParts * 4), `${sec.widget}`);
            saveSectorWidgets();
            if (ped && ped.lbl) {
              ped.lbl.sNode.textContent = `Built: ${sec.widgetsBuilt.toLocaleString()} · ${unlockedParts}/8 Parts (+$${pay.toLocaleString()})`;
            }
          }
        }
      } else if (ped && ped.lbl) {
        ped.lbl.sNode.textContent = `💀 SECTOR DOWN! Fix LVL ${sec.faultIslandId + 1} to resume!`;
      }
    });

    // 3. Refresh HUD Sector button & Blackout Alarm Banner (throttled)
    sectorHudTick += dt;
    if (sectorHudTick >= 0.2) {
      sectorHudTick = 0;
      const curIsl = ISLANDS[state.curIslandId];
      const curSec = (curIsl && curIsl.sectorId != null) ? MEMORY_SECTORS[curIsl.sectorId] : MEMORY_SECTORS[0];
      if (btnSectorMap && curSec) {
        if (firstDownSec) {
          btnSectorMap.textContent = `🚨 SEC ${firstDownSec.hex} DOWN`;
          btnSectorMap.classList.add('is-down');
        } else {
          btnSectorMap.textContent = `🧠 ${curSec.hex} · ${curSec.widgetsBuilt}📦`;
          btnSectorMap.classList.remove('is-down');
        }
      }
      if (sectorDownBanner && sectorDownText) {
        if (firstDownSec && firstDownSec.faultMachine) {
          const fm = firstDownSec.faultMachine;
          const fIsl = ISLANDS[firstDownSec.faultIslandId];
          sectorDownBanner.hidden = false;
          sectorDownText.textContent = `🚨 SECTOR ${firstDownSec.hex} (${firstDownSec.name}) SEGFAULT! ${fm.id.toUpperCase()} failed on ${fIsl ? fIsl.badge : 'LVL'} — ALL 8 PARTS OFFLINE!`;
          activeFaultJumpIsland = firstDownSec.faultIslandId;
          activeFaultJumpPos = fm.pos;
        } else {
          sectorDownBanner.hidden = true;
          activeFaultJumpIsland = -1;
          activeFaultJumpPos = null;
        }
      }
      tickSlopTod(0.2);
    }
  }

  function drawMinimapSectors(ctx, minX, maxX, minZ, maxZ, W, H) {
    const pad = 10;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const sc = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
    const ox = (W - spanX * sc) * 0.5;
    const oy = (H - spanZ * sc) * 0.5;
    MEMORY_SECTORS.forEach((sec) => {
      if (!sec.bounds) return;
      const x = ox + (sec.bounds.minX - minX) * sc;
      const y = oy + (sec.bounds.minZ - minZ) * sc;
      const w = (sec.bounds.maxX - sec.bounds.minX) * sc;
      const h = (sec.bounds.maxZ - sec.bounds.minZ) * sc;
      ctx.strokeStyle = sec.down ? '#ef4444' : sec.css;
      ctx.lineWidth = sec.down ? 2.2 : 1.1;
      ctx.strokeRect(x, y, w, h);
      if (sec.down) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
        ctx.fillRect(x, y, w, h);
      }
      ctx.fillStyle = sec.down ? '#fecaca' : '#e2e8f0';
      ctx.font = 'bold 8px sans-serif';
      ctx.fillText(sec.hex, x + 2, y + 8);
    });
  }

  function renderSectorModal() {
    if (!sectorGridEl) return;
    sectorGridEl.replaceChildren();
    MEMORY_SECTORS.forEach((sec) => {
      const card = document.createElement('div');
      card.className = 'sector-card' + (sec.down ? ' is-down' : '');

      const head = document.createElement('div');
      head.className = 'sector-card-head';
      const title = document.createElement('span');
      title.textContent = `SECTOR ${sec.hex} [${sec.range}] · ${sec.name}`;
      const pill = document.createElement('span');
      pill.className = 'sector-status-pill' + (sec.down ? ' is-down' : '');
      pill.textContent = sec.down ? '💀 SEGFAULT DOWN' : '● ONLINE';
      head.append(title, pill);

      const wRow = document.createElement('div');
      wRow.className = 'sector-widget-row';
      const wName = document.createElement('span');
      wName.textContent = `End Widget (Part 8/8): ${sec.widget}`;
      const wCnt = document.createElement('span');
      wCnt.textContent = `Built: ${sec.widgetsBuilt.toLocaleString()} (${Math.round(sec.progress * 100)}%)`;
      wRow.append(wName, wCnt);

      const pGrid = document.createElement('div');
      pGrid.className = 'sector-parts-grid';
      sec.islandIds.forEach((id, pIdx) => {
        const isl = ISLANDS[id];
        if (!isl) return;
        const chip = document.createElement('button');
        chip.type = 'button';
        const isFault = sec.down && sec.faultIslandId === id;
        chip.className = 'sector-part-chip' + (isFault ? ' is-fault' : isl.mastered ? ' is-done' : isl.unlocked ? ' is-open' : '');
        const pName = sec.parts[pIdx] || `Part ${pIdx + 1}`;
        chip.textContent = `${isl.memAddrHex} ${pName}`;
        chip.title = `${isl.badge} ${isl.name} — ${pName}${isFault ? ' [MACHINE FAULT!]' : isl.unlocked ? ' (Click to teleport)' : ' (Locked)'}`;
        chip.addEventListener('click', () => {
          if (!isl.unlocked) return;
          player.pos.set(isl.cx, isl.y || 0, isl.cz + 3);
          state.curIslandId = isl.id;
          updateHUD();
          updateGoal();
          if (sectorBackdrop) sectorBackdrop.classList.remove('open');
        });
        pGrid.appendChild(chip);
      });

      card.append(head, wRow, pGrid);
      sectorGridEl.appendChild(card);
    });
  }

  if (btnSectorMap && sectorBackdrop) {
    btnSectorMap.addEventListener('click', () => {
      renderSectorModal();
      sectorBackdrop.classList.add('open');
    });
  }
  if (btnCloseSector && sectorBackdrop) {
    btnCloseSector.addEventListener('click', () => sectorBackdrop.classList.remove('open'));
  }
  if (sectorBackdrop) {
    sectorBackdrop.addEventListener('click', (e) => { if (e.target === sectorBackdrop) sectorBackdrop.classList.remove('open'); });
  }
  if (btnSectorJumpFault) {
    btnSectorJumpFault.addEventListener('click', () => {
      if (activeFaultJumpIsland >= 0 && ISLANDS[activeFaultJumpIsland]) {
        const isl = ISLANDS[activeFaultJumpIsland];
        const px = activeFaultJumpPos ? activeFaultJumpPos.x : isl.cx;
        const pz = activeFaultJumpPos ? activeFaultJumpPos.z + 2.4 : isl.cz;
        player.pos.set(px, isl.y || 0, pz);
        state.curIslandId = isl.id;
        updateHUD();
        updateGoal();
      }
    });
  }

  // =========================================================================
  // 4-CLASS SKILL TREES: HIGH FANTASY, MAGIC, ROBOTS & CRO-MAGNON
  // =========================================================================
  const SHIFT_CYCLE = [
    { name: '🌅 DAWN SHIFT',       focus: 'fantasy', desc: 'High Fantasy Fault-Fix +15%' },
    { name: '☀️ MORNING SHIFT',    focus: 'robot',   desc: 'Robot Mechatronics +15%' },
    { name: '🌤️ AFTERNOON SHIFT',  focus: 'cromag',  desc: 'Cro-Magnon Tools +15%' },
    { name: '🌇 DUSK SHIFT',       focus: 'magic',   desc: 'Wizard Compilers +15%' },
    { name: '🌙 NIGHT SHIFT',      focus: 'magic',   desc: 'Wizard Compilers +15%' },
    { name: '🌑 GRAVEYARD SHIFT',  focus: 'fantasy', desc: 'High Fantasy Fault-Fix +15%' },
  ];

  const SKILL_TREES = {
    fantasy: {
      id: 'fantasy',
      title: '🧝 High Fantasy Tree — Logic Fault Specialists',
      subtitle: 'Elves, Orcs, Trolls & Dwarves excel at hunting down and fixing logic faults & sector blackouts.',
      branches: [
        {
          id: 'elves', name: '🧝 High-Elf Circuit Wardens',
          tiers: [
            { name: 'Elven Spark-Scout',     rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Fault Resist ×1.00' },
            { name: 'Silver-Gate Ranger',    rank: 'Tier II',  reqLv: 3,  cost: 2400,    bonus: '+20% Logic Fault Resist' },
            { name: 'Starlight Debugger',    rank: 'Tier III', reqLv: 8,  cost: 32000,   bonus: '+45% Logic Fault Resist' },
            { name: 'High-Elf Logic Lord',   rank: 'Tier IV',  reqLv: 16, cost: 420000,  bonus: '+85% Logic Fault Resist' },
            { name: 'Immortal Fault-Seer',   rank: 'Tier V',   reqLv: 28, cost: 6000000, bonus: '+160% Logic Fault Resist' },
          ],
        },
        {
          id: 'orcs', name: '🧌 Orc & Troll Wire-Breakers',
          tiers: [
            { name: 'Goblin Fuse-Sniffer',   rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Surge Shield ×1.00' },
            { name: 'Orc Iron-Patcher',      rank: 'Tier II',  reqLv: 4,  cost: 3500,    bonus: '+18% Fault Resist & +8% Speed' },
            { name: 'Bridge-Troll Grounder', rank: 'Tier III', reqLv: 10, cost: 48000,   bonus: '+40% Fault Resist & +18% Speed' },
            { name: 'War-Troll Breaker',     rank: 'Tier IV',  reqLv: 18, cost: 620000,  bonus: '+75% Fault Resist & +32% Speed' },
            { name: 'Mountain-King Bulwark', rank: 'Tier V',   reqLv: 30, cost: 8200000, bonus: '+140% Fault Resist & +55% Speed' },
          ],
        },
        {
          id: 'dwarves', name: '🪓 Deep-Mountain Dwarves',
          tiers: [
            { name: 'Delve Wire-Tinker',     rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Forge Cash ×1.00' },
            { name: 'Bronze-Rune Smith',     rank: 'Tier II',  reqLv: 5,  cost: 5200,    bonus: '+15% Fault Resist & +20% Cash' },
            { name: 'Anvil Gatekeeper',      rank: 'Tier III', reqLv: 12, cost: 72000,   bonus: '+35% Fault Resist & +50% Cash' },
            { name: 'Mithril Forgemaster',   rank: 'Tier IV',  reqLv: 22, cost: 920000,  bonus: '+65% Fault Resist & +95% Cash' },
            { name: 'Runelord Architect',    rank: 'Tier V',   reqLv: 34, cost: 12000000,bonus: '+120% Fault Resist & +180% Cash' },
          ],
        },
      ],
    },
    magic: {
      id: 'magic',
      title: '🧙 Magic Tree — Software & Compiler Wizards',
      subtitle: 'Wizards, Rune Scribes & Arcane Compilers turbocharge software XP, optimization passes & code mastery.',
      branches: [
        {
          id: 'compilers', name: '📜 Compiler Wizards',
          tiers: [
            { name: 'Hedge Byte-Scribe',     rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Compiler XP ×1.00' },
            { name: 'Bytecode Mage',         rank: 'Tier II',  reqLv: 3,  cost: 2800,    bonus: '+25% Software & Compiler XP' },
            { name: 'Optimizer Sage',        rank: 'Tier III', reqLv: 9,  cost: 42000,   bonus: '+65% Software & Compiler XP' },
            { name: 'Arch-Wizard of IR',     rank: 'Tier IV',  reqLv: 18, cost: 580000,  bonus: '+120% Software & Compiler XP' },
            { name: 'Grand Astral Compiler', rank: 'Tier V',   reqLv: 30, cost: 8500000, bonus: '+220% Software & Compiler XP' },
          ],
        },
        {
          id: 'kernel_mages', name: '🔮 Kernel Enchanters',
          tiers: [
            { name: 'Rune Novice',           rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Kernel Sync ×1.00' },
            { name: 'Pointer Sorcerer',      rank: 'Tier II',  reqLv: 5,  cost: 4800,    bonus: '+20% XP & +12% Speed' },
            { name: 'Stack Alchemist',       rank: 'Tier III', reqLv: 11, cost: 68000,   bonus: '+50% XP & +28% Speed' },
            { name: 'Void-Pointer Warlock',  rank: 'Tier IV',  reqLv: 20, cost: 840000,  bonus: '+95% XP & +55% Speed' },
            { name: 'Arcane OS Sovereign',   rank: 'Tier V',   reqLv: 32, cost: 11500000,bonus: '+175% XP & +110% Speed' },
          ],
        },
      ],
      spells: [
        { id: 'efficiency', name: '⚡ JIT Overclock',     max: 10, baseLv: 2, baseCost: 1200, desc: '+10% machine & pipeline speed per rank.' },
        { id: 'unbreaking', name: '🛡️ Bounds Check Ward', max: 10, baseLv: 2, baseCost: 1500, desc: '+12% fault & blackout resistance per rank.' },
        { id: 'fortune',    name: '💎 Zero-Copy Cache',   max: 10, baseLv: 3, baseCost: 2200, desc: '+15% widget & shipping cash per rank.' },
        { id: 'mending',    name: '✨ Hot-Patch Spell',   max: 10, baseLv: 3, baseCost: 1800, desc: '+18% repair bonus per rank.' },
        { id: 'looting',    name: '🟢 Tail-Call Mastery', max: 10, baseLv: 2, baseCost: 1400, desc: '+16% XP from every factory action per rank.' },
        { id: 'swift',      name: '🥾 Branch Predictor',  max: 10, baseLv: 4, baseCost: 2500, desc: '+6% hero movement speed per rank.' },
      ],
    },
    robot: {
      id: 'robot',
      title: '🤖 Robot Tree — Mechatronics Engineers',
      subtitle: 'Tracked compactors, dome-droids & blocky voxel-bots dominate motors, conveyors, lasers & air rams.',
      branches: [
        {
          id: 'compactor', name: '📦 Compactor Track-Bots',
          tiers: [
            { name: 'Scrap Cube-Bot',        rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Mechatronics ×1.00' },
            { name: 'Treaded Hauler',        rank: 'Tier II',  reqLv: 3,  cost: 2500,    bonus: '+18% Machine & Belt Speed' },
            { name: 'Hydraulic Compactor',   rank: 'Tier III', reqLv: 8,  cost: 36000,   bonus: '+42% Machine & Belt Speed' },
            { name: 'Heavy Track-Unit',      rank: 'Tier IV',  reqLv: 16, cost: 460000,  bonus: '+80% Machine & Belt Speed' },
            { name: 'Orbital Salvage Titan', rank: 'Tier V',   reqLv: 28, cost: 6800000, bonus: '+150% Machine & Belt Speed' },
          ],
        },
        {
          id: 'astromech', name: '🛸 Astromech Dome-Droids',
          tiers: [
            { name: 'Beep-Boop Utility',     rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Servo Sync ×1.00' },
            { name: 'Dome Repair-Droid',     rank: 'Tier II',  reqLv: 4,  cost: 3800,    bonus: '+14% Speed & +15% Fault Resist' },
            { name: 'Servo Astromech',       rank: 'Tier III', reqLv: 10, cost: 52000,   bonus: '+34% Speed & +35% Fault Resist' },
            { name: '3-Phase Gyro-Droid',    rank: 'Tier IV',  reqLv: 19, cost: 680000,  bonus: '+68% Speed & +65% Fault Resist' },
            { name: 'Encoded Apex Droid',    rank: 'Tier V',   reqLv: 31, cost: 9200000, bonus: '+130% Speed & +120% Fault Resist' },
          ],
        },
        {
          id: 'voxelbot', name: '🧱 Blocky Voxel-Bots',
          tiers: [
            { name: 'Cube-Frame Worker',     rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Assembly ×1.00' },
            { name: 'Block-Builder Bot',     rank: 'Tier II',  reqLv: 5,  cost: 5000,    bonus: '+15% Speed & +20% Cash' },
            { name: 'Modular Piston-Unit',   rank: 'Tier III', reqLv: 12, cost: 75000,   bonus: '+36% Speed & +50% Cash' },
            { name: 'Diamond-Core Chassis',  rank: 'Tier IV',  reqLv: 21, cost: 960000,  bonus: '+70% Speed & +95% Cash' },
            { name: 'Quantum Mecha-Frame',   rank: 'Tier V',   reqLv: 34, cost: 13500000,bonus: '+135% Speed & +180% Cash' },
          ],
        },
      ],
    },
    cromag: {
      id: 'cromag',
      title: '🦴 Cro-Magnon Tree — Primal Tool Masters',
      subtitle: 'Flint knappers, bone smiths & hearth pioneers master hand tools, heavy hauling & raw resource yield.',
      branches: [
        {
          id: 'knapper', name: '🪨 Flint & Chisel Knappers',
          tiers: [
            { name: 'Flint Chipper',         rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Tool Yield ×1.00' },
            { name: 'Bone-Needle Maker',     rank: 'Tier II',  reqLv: 3,  cost: 2400,    bonus: '+25% Cash & +5% Walk Speed' },
            { name: 'Obsidian Carver',       rank: 'Tier III', reqLv: 9,  cost: 38000,   bonus: '+60% Cash & +10% Walk Speed' },
            { name: 'Master Tool-Knapper',   rank: 'Tier IV',  reqLv: 17, cost: 520000,  bonus: '+115% Cash & +16% Walk Speed' },
            { name: 'Apex Primal Artisan',   rank: 'Tier V',   reqLv: 29, cost: 7600000, bonus: '+210% Cash & +24% Walk Speed' },
          ],
        },
        {
          id: 'mammoth', name: '🔨 Mammoth-Bone Smiths',
          tiers: [
            { name: 'Club Swinger',          rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Lever Force ×1.00' },
            { name: 'Stone-Axe Tinker',      rank: 'Tier II',  reqLv: 5,  cost: 4600,    bonus: '+20% Cash & +12% Machine Speed' },
            { name: 'Antler-Lever Engineer', rank: 'Tier III', reqLv: 11, cost: 64000,   bonus: '+50% Cash & +28% Machine Speed' },
            { name: 'Mammoth-Rib Crane',     rank: 'Tier IV',  reqLv: 20, cost: 820000,  bonus: '+95% Cash & +55% Machine Speed' },
            { name: 'Paleolithic Forgemaster',rank:'Tier V',   reqLv: 33, cost: 11800000,bonus: '+180% Cash & +105% Machine Speed' },
          ],
        },
        {
          id: 'hearth', name: '🔥 Hearth-Fire Pioneers',
          tiers: [
            { name: 'Spark Striker',         rank: 'Tier I',   reqLv: 1,  cost: 0,       bonus: 'Base Craft XP ×1.00' },
            { name: 'Ember Keeper',          rank: 'Tier II',  reqLv: 4,  cost: 3600,    bonus: '+18% XP & +6% Walk Speed' },
            { name: 'Kiln-Clay Smelter',     rank: 'Tier III', reqLv: 10, cost: 50000,   bonus: '+45% XP & +12% Walk Speed' },
            { name: 'Bronze-Age Trailblazer',rank: 'Tier IV',  reqLv: 19, cost: 660000,  bonus: '+88% XP & +18% Walk Speed' },
            { name: 'Dawn-of-Tools Legend',  rank: 'Tier V',   reqLv: 32, cost: 9400000, bonus: '+165% XP & +25% Walk Speed' },
          ],
        },
      ],
    },
  };

  const ALL_SKILL_BRANCHES = [
    ...SKILL_TREES.fantasy.branches,
    ...SKILL_TREES.magic.branches,
    ...SKILL_TREES.robot.branches,
    ...SKILL_TREES.cromag.branches,
  ];

  const slopState = {
    xp: 0,
    level: 1,
    todIdx: 1,
    todTimer: 0,
    branches: {
      elves: 0, orcs: 0, dwarves: 0,
      compilers: 0, kernel_mages: 0,
      compactor: 0, astromech: 0, voxelbot: 0,
      knapper: 0, mammoth: 0, hearth: 0,
    },
    enchants: { efficiency: 0, unbreaking: 0, fortune: 0, mending: 0, looting: 0, swift: 0 },
  };

  try {
    const rawS = localStorage.getItem(SLOP_TREE_KEY);
    if (rawS) {
      const parsed = JSON.parse(rawS);
      if (parsed) {
        slopState.xp = Number(parsed.xp) || 0;
        slopState.level = Math.max(1, Number(parsed.level) || 1);
        if (parsed.branches) {
          // Migrate legacy branch keys cleanly if present
          if (parsed.branches.loyalist && !parsed.branches.compactor) parsed.branches.compactor = parsed.branches.loyalist;
          if (parsed.branches.mage && !parsed.branches.compilers) parsed.branches.compilers = parsed.branches.mage;
          if (parsed.branches.dwarf && !parsed.branches.dwarves) parsed.branches.dwarves = parsed.branches.dwarf;
          Object.assign(slopState.branches, parsed.branches);
        }
        if (parsed.enchants) Object.assign(slopState.enchants, parsed.enchants);
      }
    }
  } catch (_) {}

  function saveSlopState() {
    if (skipSaveOnUnload) return;
    try { localStorage.setItem(SLOP_TREE_KEY, JSON.stringify(slopState)); } catch (_) {}
  }

  function xpForSlopLevel(lv) {
    return Math.round(80 * Math.pow(Math.max(1, lv), 2.45));
  }

  function getSlopBonuses() {
    const tod = SHIFT_CYCLE[slopState.todIdx] || SHIFT_CYCLE[1];
    const b = slopState.branches;
    const tVal = (arr, k) => arr[b[k] || 0] || 1.0;

    // 1. High Fantasy -> Fault Resist
    const fantasyRes = tVal([1, 1.20, 1.45, 1.85, 2.60], 'elves')
      * tVal([1, 1.18, 1.40, 1.75, 2.40], 'orcs')
      * tVal([1, 1.15, 1.35, 1.65, 2.20], 'dwarves')
      * (tod.focus === 'fantasy' ? 1.15 : 1.0);

    // 2. Magic (Wizards) -> Software & Compilers (XP + spell boosts)
    const magicXp = tVal([1, 1.25, 1.65, 2.20, 3.20], 'compilers')
      * tVal([1, 1.20, 1.50, 1.95, 2.75], 'kernel_mages')
      * (tod.focus === 'magic' ? 1.15 : 1.0);

    // 3. Robots -> Mechatronics (Machine & Belt Speed)
    const robotSpeed = tVal([1, 1.18, 1.42, 1.80, 2.50], 'compactor')
      * tVal([1, 1.14, 1.34, 1.68, 2.30], 'astromech')
      * tVal([1, 1.15, 1.36, 1.70, 2.35], 'voxelbot')
      * (tod.focus === 'robot' ? 1.15 : 1.0);

    // 4. Cro-Magnon -> Tool Mastery (Cash + Walk Speed)
    const cromagCash = tVal([1, 1.25, 1.60, 2.15, 3.10], 'knapper')
      * tVal([1, 1.20, 1.50, 1.95, 2.80], 'mammoth')
      * (tod.focus === 'cromag' ? 1.15 : 1.0);
    const cromagWalk = tVal([1, 1.05, 1.10, 1.16, 1.24], 'knapper')
      * tVal([1, 1.06, 1.12, 1.18, 1.25], 'hearth');

    // Cross-branch secondary perks
    const extraSpeed = tVal([1, 1.08, 1.18, 1.32, 1.55], 'orcs')
      * tVal([1, 1.12, 1.28, 1.55, 2.10], 'kernel_mages')
      * tVal([1, 1.12, 1.28, 1.55, 2.05], 'mammoth');
    const extraCash = tVal([1, 1.20, 1.50, 1.95, 2.80], 'dwarves')
      * tVal([1, 1.20, 1.50, 1.95, 2.80], 'voxelbot');
    const extraRes = tVal([1, 1.15, 1.35, 1.65, 2.20], 'astromech');
    const extraXp = tVal([1, 1.18, 1.45, 1.88, 2.65], 'hearth');

    const ch = (typeof getActiveCharacterDef === 'function') ? getActiveCharacterDef() : null;
    const cp = (ch && ch.perk) ? ch.perk : {};
    const sb = (typeof getSalvageBonuses === 'function') ? getSalvageBonuses() : { speedMult: 1, cashMult: 1, xpMult: 1 };
    return {
      speedMult:   robotSpeed * extraSpeed * (1 + (slopState.enchants.efficiency || 0) * 0.10) * (cp.speedMult || 1) * (sb.speedMult || 1),
      faultResist: fantasyRes * extraRes * (1 + (slopState.enchants.unbreaking || 0) * 0.12) * (cp.faultResist || 1),
      cashMult:    cromagCash * extraCash * (1 + (slopState.enchants.fortune || 0) * 0.15) * (cp.cashMult || 1) * (sb.cashMult || 1),
      xpMult:      magicXp * extraXp * (1 + (slopState.enchants.looting || 0) * 0.16) * (cp.xpMult || 1) * (sb.xpMult || 1),
      walkMult:    cromagWalk * (1 + (slopState.enchants.swift || 0) * 0.06) * (cp.walkMult || 1),
    };
  }

  function addSlopXp(baseAmt, _reason) {
    const gain = Math.max(1, Math.round(baseAmt * getSlopBonuses().xpMult));
    slopState.xp += gain;
    let leveled = false;
    while (slopState.xp >= xpForSlopLevel(slopState.level)) {
      slopState.xp -= xpForSlopLevel(slopState.level);
      slopState.level++;
      leveled = true;
    }
    if (leveled) {
      sfxUnlock();
      const curIsl = ISLANDS[state.curIslandId] || ISLANDS[0];
      spawnFloatText(new THREE.Vector3(curIsl.cx, (curIsl.y || 0) + 3.6, curIsl.cz), `⚔️ SKILL LEVEL UP! LVL ${slopState.level}!`, '#84cc16');
    }
    saveSlopState();
    if (slopBackdrop && slopBackdrop.classList.contains('open')) renderSlopTreeModal();
  }

  function tickSlopTod(dt) {
    slopState.todTimer += dt;
    if (slopState.todTimer >= 45) {
      slopState.todTimer = 0;
      slopState.todIdx = (slopState.todIdx + 1) % SHIFT_CYCLE.length;
      if (slopBackdrop && slopBackdrop.classList.contains('open')) renderSlopTreeModal();
    }
  }

  const btnSlopTree = document.getElementById('btn-slop-tree');
  const slopBackdrop = document.getElementById('slop-tree-backdrop');
  const btnCloseSlop = document.getElementById('btn-close-slop');
  const slopTodBadge = document.getElementById('slop-tod-badge');
  const slopUnitTitle = document.getElementById('slop-unit-title');
  const slopXpNums = document.getElementById('slop-xp-nums');
  const mcXpBarFill = document.getElementById('mc-xp-bar-fill');
  const btnMineCobble = document.getElementById('btn-mine-cobble');
  const slopBonusesSummary = document.getElementById('slop-bonuses-summary');

  const tabTreeFantasy = document.getElementById('tab-tree-fantasy');
  const tabTreeMagic   = document.getElementById('tab-tree-magic');
  const tabTreeRobot   = document.getElementById('tab-tree-robot');
  const tabTreeCromag  = document.getElementById('tab-tree-cromag');
  const tabSlopChars   = document.getElementById('tab-slop-chars');

  const bodyFantasy = document.getElementById('slop-fantasy-body');
  const bodyMagic   = document.getElementById('slop-magic-body');
  const bodyRobot   = document.getElementById('slop-robot-body');
  const bodyCromag  = document.getElementById('slop-cromag-body');
  const slopCharsBody = document.getElementById('slop-chars-body');

  function getHighestUnitTitle() {
    let bestTier = 0;
    let bestObj = ALL_SKILL_BRANCHES[0].tiers[0];
    ALL_SKILL_BRANCHES.forEach((b) => {
      const t = slopState.branches[b.id] || 0;
      if (t >= bestTier) { bestTier = t; bestObj = b.tiers[t]; }
    });
    return `Lv.${slopState.level} ${bestObj.name} [${bestObj.rank}]`;
  }

  function renderTreeInto(container, treeDef) {
    if (!container || !treeDef) return;
    container.replaceChildren();

    const banner = document.createElement('div');
    banner.className = 'skill-tree-banner';
    const bTitle = document.createElement('strong');
    bTitle.textContent = treeDef.title;
    const bSub = document.createElement('span');
    bSub.textContent = treeDef.subtitle;
    banner.append(bTitle, bSub);
    container.appendChild(banner);

    treeDef.branches.forEach((br) => {
      const col = document.createElement('div');
      col.className = 'skill-branch';
      const h = document.createElement('div');
      h.className = 'skill-branch-head';
      h.textContent = br.name;
      col.appendChild(h);

      const ownedTier = slopState.branches[br.id] || 0;
      br.tiers.forEach((tier, tIdx) => {
        const node = document.createElement('div');
        const isOwned = tIdx <= ownedTier;
        const isNext = tIdx === ownedTier + 1;
        node.className = 'skill-hex-node' + (isOwned ? ' is-owned' : isNext ? ' is-next' : '');

        const top = document.createElement('div');
        top.className = 'skill-node-top';
        const nm = document.createElement('span');
        nm.textContent = `⬡ ${tier.name} [${tier.rank}]`;
        const tag = document.createElement('span');
        tag.textContent = isOwned ? '✓ ACTIVE' : `Req Lv.${tier.reqLv}`;
        top.append(nm, tag);

        const sub = document.createElement('div');
        sub.className = 'skill-node-sub';
        sub.textContent = tier.bonus;

        node.append(top, sub);
        if (isNext) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'hud-btn shop-btn';
          const canAfford = slopState.level >= tier.reqLv && state.cash >= tier.cost;
          btn.textContent = canAfford
            ? `⚔️ Advance ($${tier.cost.toLocaleString()})`
            : `Need Lv.${tier.reqLv} & $${tier.cost.toLocaleString()}`;
          btn.disabled = !canAfford;
          btn.addEventListener('click', () => {
            if (slopState.level < tier.reqLv || state.cash < tier.cost) return;
            state.cash -= tier.cost;
            slopState.branches[br.id] = tIdx;
            saveSlopState();
            updateHUD();
            sfxUnlock();
            renderSlopTreeModal();
          });
          node.appendChild(btn);
        }
        col.appendChild(node);
      });
      container.appendChild(col);
    });

    if (treeDef.spells) {
      treeDef.spells.forEach((en) => {
        const rank = slopState.enchants[en.id] || 0;
        const card = document.createElement('div');
        card.className = 'mc-ench-card';
        const title = document.createElement('div');
        title.className = 'mc-ench-title';
        title.textContent = `${en.name} ${rank > 0 ? ['I','II','III','IV','V','VI','VII','VIII','IX','X'][rank - 1] : '0'} / X`;
        const desc = document.createElement('div');
        desc.className = 'mc-ench-desc';
        desc.textContent = en.desc;
        card.append(title, desc);

        if (rank < en.max) {
          const reqLv = en.baseLv + rank * 3;
          const cost = Math.round(en.baseCost * Math.pow(3.2, rank));
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'hud-btn accent';
          const ok = slopState.level >= reqLv && state.cash >= cost;
          btn.textContent = ok
            ? `✨ Cast Rank ${rank + 1} ($${cost.toLocaleString()})`
            : `Need Lv.${reqLv} & $${cost.toLocaleString()}`;
          btn.disabled = !ok;
          btn.addEventListener('click', () => {
            if (slopState.level < reqLv || state.cash < cost) return;
            state.cash -= cost;
            slopState.enchants[en.id] = rank + 1;
            saveSlopState();
            updateHUD();
            sfxUnlock();
            renderSlopTreeModal();
          });
          card.appendChild(btn);
        } else {
          const maxed = document.createElement('div');
          maxed.className = 'skill-node-sub';
          maxed.textContent = '★ MAX ARCANE RANK X';
          card.appendChild(maxed);
        }
        container.appendChild(card);
      });
    }
  }

  function renderSlopTreeModal() {
    const tod = SHIFT_CYCLE[slopState.todIdx] || SHIFT_CYCLE[1];
    const req = xpForSlopLevel(slopState.level);
    const pct = Math.min(100, Math.round((slopState.xp / Math.max(1, req)) * 100));
    const b = getSlopBonuses();
    if (slopTodBadge) slopTodBadge.textContent = `${tod.name} (${tod.desc})`;
    if (slopUnitTitle) slopUnitTitle.textContent = getHighestUnitTitle();
    if (slopXpNums) slopXpNums.textContent = `XP: ${slopState.xp.toLocaleString()} / ${req.toLocaleString()} · Level ${slopState.level}`;
    if (mcXpBarFill) mcXpBarFill.style.width = `${pct}%`;
    if (slopBonusesSummary) {
      slopBonusesSummary.textContent = `Speed ×${b.speedMult.toFixed(2)} · Cash ×${b.cashMult.toFixed(2)} · Fault Resist ×${b.faultResist.toFixed(2)} · XP ×${b.xpMult.toFixed(2)}`;
    }
    renderTreeInto(bodyFantasy, SKILL_TREES.fantasy);
    renderTreeInto(bodyMagic,   SKILL_TREES.magic);
    renderTreeInto(bodyRobot,   SKILL_TREES.robot);
    renderTreeInto(bodyCromag,  SKILL_TREES.cromag);
  }

  if (btnSlopTree && slopBackdrop) {
    btnSlopTree.addEventListener('click', () => {
      renderSlopTreeModal();
      slopBackdrop.classList.add('open');
    });
  }
  if (btnCloseSlop && slopBackdrop) {
    btnCloseSlop.addEventListener('click', () => slopBackdrop.classList.remove('open'));
  }
  if (slopBackdrop) {
    slopBackdrop.addEventListener('click', (e) => { if (e.target === slopBackdrop) slopBackdrop.classList.remove('open'); });
  }

  // =========================================================================
  // PLAYABLE 3D HERO CLASS SHOWCASE & CUSTOMIZER (Persisted in localStorage)
  // =========================================================================
  const CHAR_STORAGE_KEY = 'bit_factory_character_v1';
  const CHAR_CUSTOM_KEY = 'bit_factory_char_custom_v1';
  const LEGACY_CHAR_ALIAS = { steve: 'voxel', wesnoth: 'elf', dwarf: 'troll', creeper: 'bot' };

  const PLAYABLE_CHARACTERS = [
    {
      id: 'bot',
      name: '🤖 Classic Bit-Bot',
      tag: 'Robot · Mechatronics',
      desc: 'Original cobalt-and-cyan factory worker bot with glowing visor, antenna & servo joints.',
      perkLabel: '+5% Mechatronics Speed',
      perk: { speedMult: 1.05 },
      colors: { body: 0x3b82f6, trim: 0x1d4ed8, head: 0xf8fafc, visor: 0x0f172a, eye: 0x38bdf8, ant: 0xfacc15, arm: 0xe2e8f0, hand: 0x1d4ed8, leg: 0x1e293b, foot: 0x1d4ed8 },
      showVisor: true,
      defaults: { headgear: 'antenna', rightHand: 'wrench', leftHand: 'none', aura: 'none', scale: '1.0' },
    },
    {
      id: 'voxel',
      name: '🧱 Voxel Block-Bot',
      tag: 'Robot · Mechatronics',
      desc: 'Chunky cubic builder-bot with blocky chassis, cyan crystal pickaxe & heavy piston arms.',
      perkLabel: '+8% Mechatronics & XP',
      perk: { speedMult: 1.04, xpMult: 1.06 },
      colors: { body: 0x06b6d4, trim: 0x0891b2, head: 0xe0ac69, visor: 0x1e293b, eye: 0x60a5fa, ant: 0x22d3ee, arm: 0xe0ac69, hand: 0xc68642, leg: 0x1d4ed8, foot: 0x475569 },
      showVisor: false,
      defaults: { headgear: 'block_cap', rightHand: 'pickaxe', leftHand: 'none', aura: 'none', scale: '1.0' },
    },
    {
      id: 'dome',
      name: '🛸 Astromech Dome-Droid',
      tag: 'Robot · Mechatronics',
      desc: 'Sleek white-and-cobalt utility dome-droid built for encoders, 3-phase motors & laser sensors.',
      perkLabel: '+8% Machine Speed',
      perk: { speedMult: 1.08 },
      colors: { body: 0xf1f5f9, trim: 0x2563eb, head: 0xe2e8f0, visor: 0x0f172a, eye: 0x38bdf8, ant: 0xef4444, arm: 0xcbd5e1, hand: 0x2563eb, leg: 0x94a3b8, foot: 0x1e3a8a },
      showVisor: true,
      defaults: { headgear: 'dome_radar', rightHand: 'wrench', leftHand: 'torch', aura: 'cyan', scale: '0.92' },
    },
    {
      id: 'elf',
      name: '🧝 High-Elf Sentinel',
      tag: 'High Fantasy · Faults',
      desc: 'Pointed elf ears, silver winged circlet, flowing emerald cape, kite shield & elven glaive.',
      perkLabel: '+12% Logic Fault Resist',
      perk: { faultResist: 1.12, walkMult: 1.04 },
      colors: { body: 0xcbd5e1, trim: 0x059669, head: 0xfde68a, visor: 0x0f172a, eye: 0x34d399, ant: 0x10b981, arm: 0x94a3b8, hand: 0x047857, leg: 0x475569, foot: 0x065f46 },
      showVisor: true,
      defaults: { headgear: 'knight_crest', rightHand: 'halberd', leftHand: 'shield', aura: 'lime', scale: '1.0' },
    },
    {
      id: 'troll',
      name: '🧌 Iron-Tusk Orc-Smith',
      tag: 'High Fantasy · Faults',
      desc: 'Heavy orcish jaw with ivory tusks, pointed ears, spiked iron pauldrons & rune battle-axe.',
      perkLabel: '+10% Fault Resist & +6% Cash',
      perk: { faultResist: 1.10, cashMult: 1.06 },
      colors: { body: 0x78716c, trim: 0xd97706, head: 0x86efac, visor: 0x292524, eye: 0x38bdf8, ant: 0xf59e0b, arm: 0x57534e, hand: 0xb45309, leg: 0x44403c, foot: 0x292524 },
      showVisor: false,
      defaults: { headgear: 'viking_helm', rightHand: 'axe', leftHand: 'none', aura: 'gold', scale: '1.10' },
    },
    {
      id: 'mage',
      name: '🧙 Arcane Compiler-Wizard',
      tag: 'Magic · Compilers',
      desc: 'Deep violet robes, gold trim, tall pointy wizard hat & a glowing cyan compiler crystal staff.',
      perkLabel: '+12% Software & Compiler XP',
      perk: { xpMult: 1.12 },
      colors: { body: 0x6d28d9, trim: 0xf59e0b, head: 0x1e1b4b, visor: 0x090d16, eye: 0x22d3ee, ant: 0x22d3ee, arm: 0x5b21b6, hand: 0xf59e0b, leg: 0x312e81, foot: 0x4c1d95 },
      showVisor: true,
      defaults: { headgear: 'wizard_hat', rightHand: 'staff', leftHand: 'none', aura: 'magenta', scale: '1.0' },
    },
    {
      id: 'cromag',
      name: '🦴 Cro-Magnon Toolmaker',
      tag: 'Cro-Magnon · Tools',
      desc: 'Shaggy mammoth-fur pelt, bone topknot, drags a massive flint club & carries a hearth torch.',
      perkLabel: '+10% Tool Cash & +8% Walk',
      perk: { cashMult: 1.10, walkMult: 1.08 },
      colors: { body: 0x92400e, trim: 0xd97706, head: 0xfdba74, visor: 0x451a03, eye: 0xfbbf24, ant: 0xf97316, arm: 0xd97706, hand: 0x78350f, leg: 0x78350f, foot: 0x451a03 },
      showVisor: false,
      defaults: { headgear: 'bone_crest', rightHand: 'hammer', leftHand: 'torch', aura: 'gold', scale: '1.05' },
    },
  ];

  const AURA_COLORS = { none: null, cyan: 0x22d3ee, magenta: 0xf472b6, lime: 0x4ade80, gold: 0xfacc15 };

  function hexNumToCss(n) {
    return '#' + (Number(n) & 0xffffff).toString(16).padStart(6, '0');
  }
  function cssHexToNum(s, fallback) {
    if (typeof s !== 'string') return fallback;
    const m = /^#([0-9a-f]{6})$/i.exec(s.trim());
    return m ? parseInt(m[1], 16) : fallback;
  }

  let activeCharacterId = 'bot';
  let previewCharacterId = 'bot';
  let charCustomMap = {};
  try {
    let savedChar = localStorage.getItem(CHAR_STORAGE_KEY);
    if (savedChar && LEGACY_CHAR_ALIAS[savedChar]) savedChar = LEGACY_CHAR_ALIAS[savedChar];
    if (savedChar && PLAYABLE_CHARACTERS.some((c) => c.id === savedChar)) {
      activeCharacterId = savedChar;
      previewCharacterId = savedChar;
    }
    const rawCustom = localStorage.getItem(CHAR_CUSTOM_KEY);
    if (rawCustom) {
      const parsed = JSON.parse(rawCustom);
      if (parsed && typeof parsed === 'object') charCustomMap = parsed;
    }
  } catch (_) {}

  function saveCharCustomMap() {
    if (skipSaveOnUnload) return;
    try { localStorage.setItem(CHAR_CUSTOM_KEY, JSON.stringify(charCustomMap)); } catch (_) {}
  }

  function getCharCustom(charId) {
    const def = PLAYABLE_CHARACTERS.find((c) => c.id === charId) || PLAYABLE_CHARACTERS[0];
    const saved = charCustomMap[def.id] || {};
    return {
      body: saved.body || hexNumToCss(def.colors.body),
      trim: saved.trim || hexNumToCss(def.colors.trim),
      head: saved.head || hexNumToCss(def.colors.head),
      eye: saved.eye || hexNumToCss(def.colors.eye),
      headgear: saved.headgear || def.defaults.headgear,
      rightHand: saved.rightHand || def.defaults.rightHand,
      leftHand: saved.leftHand || def.defaults.leftHand,
      aura: saved.aura || def.defaults.aura,
      scale: saved.scale || def.defaults.scale,
    };
  }

  function getActiveCharacterDef() {
    return PLAYABLE_CHARACTERS.find((c) => c.id === activeCharacterId) || PLAYABLE_CHARACTERS[0];
  }

  function clearGroupChildren(grp) {
    while (grp.children.length > 0) {
      grp.remove(grp.children[0]);
    }
  }

  function applyCharacterRig(r, def, custom) {
    if (!r || !r.torsoGroup || !r.headGroup) return;
    const c = def.colors;
    const bodyHex = cssHexToNum(custom.body, c.body);
    const trimHex = cssHexToNum(custom.trim, c.trim);
    const headHex = cssHexToNum(custom.head, c.head);
    const eyeHex  = cssHexToNum(custom.eye,  c.eye);

    if (r.torso) r.torso.material.color.setHex(bodyHex);
    if (r.chestPlate) r.chestPlate.material.color.setHex(trimHex);
    if (r.coreLight) { r.coreLight.material.color.setHex(eyeHex); r.coreLight.material.emissive.setHex(eyeHex); }
    if (r.headShell) r.headShell.material.color.setHex(headHex);
    if (r.earMat) r.earMat.color.setHex(bodyHex);
    if (r.visor) { r.visor.material.color.setHex(c.visor); r.visor.visible = def.showVisor !== false; }
    if (r.eyeMat) {
      r.eyeMat.color.setHex(eyeHex);
      r.eyeMat.emissive.setHex(eyeHex);
      r.eyeMat.emissiveIntensity = 1.0;
    }
    const showAnt = custom.headgear === 'antenna';
    if (r.antStem) r.antStem.visible = showAnt;
    if (r.antOrb) {
      r.antOrb.visible = showAnt;
      r.antOrb.material.color.setHex(eyeHex);
      r.antOrb.material.emissive.setHex(eyeHex);
    }
    if (r.armMat) r.armMat.color.setHex(c.arm);
    if (r.handMat) r.handMat.color.setHex(trimHex);
    if (r.legMat) r.legMat.color.setHex(c.leg);
    if (r.footMat) r.footMat.color.setHex(trimHex);

    if (!r._charHeadCosm)  { r._charHeadCosm  = new THREE.Group(); r.headGroup.add(r._charHeadCosm); }
    if (!r._charTorsoCosm) { r._charTorsoCosm = new THREE.Group(); r.torsoGroup.add(r._charTorsoCosm); }
    if (!r._charArmLCosm)  { r._charArmLCosm  = new THREE.Group(); r.armL.add(r._charArmLCosm); }
    if (!r._charArmRCosm)  { r._charArmRCosm  = new THREE.Group(); r.armR.add(r._charArmRCosm); }
    if (!r._charAuraCosm)  { r._charAuraCosm  = new THREE.Group(); r.root.add(r._charAuraCosm); }
    clearGroupChildren(r._charHeadCosm);
    clearGroupChildren(r._charTorsoCosm);
    clearGroupChildren(r._charArmLCosm);
    clearGroupChildren(r._charArmRCosm);
    clearGroupChildren(r._charAuraCosm);

    // =========================================================================
    // 1. RICH CLASS SILHOUETTE & TORSO ARMOR / CAPES / ROBES / PELTS
    // =========================================================================
    if (def.id === 'bot') {
      // Chamfered armored shoulder guards + twin chest status rings
      const padGeo = new THREE.OctahedronGeometry(0.22, 1);
      const padMat = new THREE.MeshStandardMaterial({ color: trimHex, metalness: 0.45, roughness: 0.25 });
      const pL = new THREE.Mesh(padGeo, padMat); pL.scale.set(1.1, 0.75, 1.15); pL.position.set(-0.54, 0.26, 0);
      const pR = pL.clone(); pR.position.x = 0.54;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.15, 0.025, 8, 16),
        new THREE.MeshBasicMaterial({ color: eyeHex })
      );
      ring.position.set(0, 0.06, 0.49);
      r._charTorsoCosm.add(pL, pR, ring);
    } else if (def.id === 'voxel') {
      // Chunky cubic voxel armor shell, square shoulder blocks & twin pack thrusters
      const vMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.65 });
      const tMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.5 });
      const boxTorso = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.78, 0.62), vMat);
      const shL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.38), tMat); shL.position.set(-0.54, 0.22, 0);
      const shR = shL.clone(); shR.position.x = 0.54;
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.66), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }));
      belt.position.y = -0.32;
      r._charTorsoCosm.add(boxTorso, shL, shR, belt);
    } else if (def.id === 'dome') {
      // Astromech ribbed utility rings + cobalt side booster pods
      const bandMat = new THREE.MeshStandardMaterial({ color: trimHex, metalness: 0.5, roughness: 0.25 });
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 8, 22), bandMat); r1.rotation.x = Math.PI / 2; r1.position.y = 0.22;
      const r2 = r1.clone(); r2.position.y = -0.18;
      const podGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.56, 10);
      const podL = new THREE.Mesh(podGeo, bandMat); podL.position.set(-0.52, -0.04, -0.14);
      const podR = podL.clone(); podR.position.x = 0.52;
      const jetMat = new THREE.MeshBasicMaterial({ color: eyeHex });
      const jL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 8), jetMat); jL.rotation.x = Math.PI; jL.position.set(-0.52, -0.38, -0.14);
      const jR = jL.clone(); jR.position.x = 0.52;
      r._charTorsoCosm.add(r1, r2, podL, podR, jL, jR);
    } else if (def.id === 'elf') {
      // Sculpted silver-emerald winged pauldrons + flowing emerald cape + waist sash
      const silMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.78, roughness: 0.22 });
      const emMat  = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.45 });
      const pL = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 6), silMat);
      pL.position.set(-0.56, 0.26, 0); pL.rotation.z = 0.65;
      const pR = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 6), silMat);
      pR.position.set(0.56, 0.26, 0); pR.rotation.z = -0.65;
      const cape = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.15, 0.08), emMat);
      cape.position.set(0, -0.22, -0.44); cape.rotation.x = 0.18;
      const clasp = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshStandardMaterial({ color: eyeHex, emissive: eyeHex, emissiveIntensity: 0.9 })
      );
      clasp.position.set(0, 0.28, 0.46);
      r._charTorsoCosm.add(pL, pR, cape, clasp);
    } else if (def.id === 'troll') {
      // Orcish heavy spiked iron pauldrons + leather war-strap + studded iron belt
      const ironMat  = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.75, roughness: 0.35 });
      const spikeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
      const pL = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), ironMat);
      pL.position.set(-0.56, 0.24, 0); pL.rotation.z = 0.45;
      const spL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 6), spikeMat);
      spL.position.set(-0.68, 0.46, 0); spL.rotation.z = 0.55;
      const pR = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), ironMat);
      pR.position.set(0.56, 0.24, 0); pR.rotation.z = -0.45;
      const spR = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 6), spikeMat);
      spR.position.set(0.68, 0.46, 0); spR.rotation.z = -0.55;
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.52, 0.16, 12), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.8 }));
      belt.position.y = -0.30;
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.12), new THREE.MeshStandardMaterial({ color: trimHex, metalness: 0.6, roughness: 0.3 }));
      buckle.position.set(0, -0.30, 0.48);
      r._charTorsoCosm.add(pL, spL, pR, spR, belt, buckle);
    } else if (def.id === 'mage') {
      // Flared arcane robe skirt + gold-trimmed shoulder mantle
      const robeMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.55 });
      const goldMat = new THREE.MeshStandardMaterial({ color: trimHex, metalness: 0.65, roughness: 0.25 });
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.68, 0.72, 16), robeMat);
      skirt.position.y = -0.42;
      const hem = new THREE.Mesh(new THREE.TorusGeometry(0.67, 0.035, 8, 22), goldMat);
      hem.rotation.x = Math.PI / 2; hem.position.y = -0.76;
      const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.62, 0.24, 14), robeMat);
      mantle.position.y = 0.28;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.04, 8, 18), goldMat);
      collar.rotation.x = Math.PI / 2; collar.position.y = 0.38;
      r._charTorsoCosm.add(skirt, hem, mantle, collar);
    } else if (def.id === 'cromag') {
      // Shaggy mammoth-fur pelt across shoulders + bone-fang waist belt
      const furMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.95 });
      const pelt = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.58, 0.52, 9), furMat);
      pelt.position.set(0, 0.08, 0);
      const furShL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), furMat); furShL.position.set(-0.52, 0.26, 0);
      const furShR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), furMat); furShR.position.set(0.52, 0.26, 0);
      const fangMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 });
      for (let i = -1; i <= 1; i++) {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 6), fangMat);
        fang.rotation.x = Math.PI;
        fang.position.set(i * 0.14, -0.26, 0.50);
        r._charTorsoCosm.add(fang);
      }
      r._charTorsoCosm.add(pelt, furShL, furShR);
    }

    // =========================================================================
    // 2. HEADGEAR & FACIAL FEATURES (Elf Ears, Orc Tusks, Wizard Hat, etc.)
    // =========================================================================
    if (custom.headgear === 'block_cap') {
      const hair = new THREE.Mesh(
        new THREE.BoxGeometry(0.96, 0.34, 0.92),
        new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 })
      );
      hair.position.set(0, 0.3, -0.02);
      const gog = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.22, 0.16),
        new THREE.MeshStandardMaterial({ color: eyeHex, emissive: eyeHex, emissiveIntensity: 0.55, roughness: 0.2 })
      );
      gog.position.set(0, 0.04, 0.42);
      r._charHeadCosm.add(hair, gog);
    } else if (custom.headgear === 'dome_radar') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.50, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: trimHex, metalness: 0.55, roughness: 0.22 })
      );
      dome.position.set(0, 0.12, 0);
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12),
        new THREE.MeshStandardMaterial({ color: eyeHex, emissive: eyeHex, emissiveIntensity: 1.1 })
      );
      lens.rotation.x = Math.PI / 2; lens.position.set(0, 0.22, 0.46);
      const dish = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.05, 0.12, 12),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.6, roughness: 0.25 })
      );
      dish.position.set(0.26, 0.56, 0.04); dish.rotation.z = -0.45;
      r._charHeadCosm.add(dome, lens, dish);
    } else if (custom.headgear === 'knight_crest') {
      // HIGH ELF: Long swept-back pointed elf ears + winged silver circlet + emerald gem + golden hair locks!
      const earMat = new THREE.MeshStandardMaterial({ color: headHex, roughness: 0.35 });
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.44, 7), earMat);
      earL.position.set(-0.56, 0.06, -0.06); earL.rotation.set(-0.22, 0, 1.18);
      const earR = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.44, 7), earMat);
      earR.position.set(0.56, 0.06, -0.06); earR.rotation.set(-0.22, 0, -1.18);

      const silMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.82, roughness: 0.18 });
      const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.032, 8, 24), silMat);
      circlet.rotation.x = Math.PI / 2; circlet.position.set(0, 0.22, 0);
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.095, 0),
        new THREE.MeshStandardMaterial({ color: eyeHex, emissive: eyeHex, emissiveIntensity: 1.1 })
      );
      gem.position.set(0, 0.24, 0.48);

      // Graceful curved elven crown wings on left/right of circlet
      const wingL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 5), silMat);
      wingL.position.set(-0.34, 0.34, 0.24); wingL.rotation.set(-0.35, 0, 0.65);
      const wingR = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 5), silMat);
      wingR.position.set(0.34, 0.34, 0.24); wingR.rotation.set(-0.35, 0, -0.65);

      // Flowing golden hair locks framing back & sides
      const hairMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.45 });
      const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.72, 0.24), hairMat);
      hairBack.position.set(0, -0.06, -0.38);
      const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.47, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), hairMat);
      hairTop.position.set(0, 0.12, -0.02);
      r._charHeadCosm.add(earL, earR, circlet, gem, wingL, wingR, hairBack, hairTop);
    } else if (custom.headgear === 'wizard_hat') {
      // Curved 2-segment pointy wizard hat + gold buckle band + flowing silver beard
      const hatMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.52 });
      const goldMat = new THREE.MeshStandardMaterial({ color: trimHex, metalness: 0.65, roughness: 0.25 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.80, 0.84, 0.06, 18), hatMat);
      brim.position.set(0, 0.34, 0);
      const cone1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.46, 0.58, 14), hatMat);
      cone1.position.set(0, 0.64, -0.02); cone1.rotation.x = -0.10;
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.56, 14), hatMat);
      cone2.position.set(0.06, 1.12, -0.16); cone2.rotation.set(-0.42, 0, -0.18);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.10, 14), goldMat);
      band.position.set(0, 0.40, 0);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.08), new THREE.MeshStandardMaterial({ color: eyeHex, emissive: eyeHex, emissiveIntensity: 0.9 }));
      buckle.position.set(0, 0.40, 0.46);
      const beard = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.58, 8), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }));
      beard.rotation.x = Math.PI; beard.position.set(0, -0.44, 0.34);
      r._charHeadCosm.add(brim, cone1, cone2, band, buckle, beard);
    } else if (custom.headgear === 'viking_helm') {
      // IRON-TUSK ORC: Heavy brow ridge, muscular jaw, TWO CURVED IVORY TUSKS, pointed orc ears, iron war-helm!
      const skinMat = new THREE.MeshStandardMaterial({ color: headHex, roughness: 0.6 });
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.28, 0.42), skinMat);
      jaw.position.set(0, -0.26, 0.24);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.28), skinMat);
      brow.position.set(0, 0.16, 0.36);

      // Two curved ivory lower tusks jutting upward from jaw
      const tuskMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.3 });
      const tuskL = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.30, 8), tuskMat);
      tuskL.position.set(-0.20, -0.10, 0.48); tuskL.rotation.set(0.22, 0, 0.24);
      const tuskR = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.30, 8), tuskMat);
      tuskR.position.set(0.20, -0.10, 0.48); tuskR.rotation.set(0.22, 0, -0.24);

      // Pointed orc ears sticking sideways
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.36, 6), skinMat);
      earL.position.set(-0.56, 0.02, 0); earL.rotation.z = 1.38;
      const earR = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.36, 6), skinMat);
      earR.position.set(0.56, 0.02, 0); earR.rotation.z = -1.38;

      // Iron war-cap with bronze horns
      const helm = new THREE.Mesh(
        new THREE.SphereGeometry(0.50, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.48),
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.3 })
      );
      helm.position.set(0, 0.16, 0);
      const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.40, 8), tuskMat);
      hornL.position.set(-0.46, 0.38, 0.04); hornL.rotation.z = 0.78;
      const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.40, 8), tuskMat);
      hornR.position.set(0.46, 0.38, 0.04); hornR.rotation.z = -0.78;
      r._charHeadCosm.add(jaw, brow, tuskL, tuskR, earL, earR, helm, hornL, hornR);
    } else if (custom.headgear === 'bone_crest') {
      // CRO-MAGNON: Heavy primal brow ridge, shaggy dark mane, bone pin in topknot & wild beard
      const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b1d0a, roughness: 0.95 });
      const skinMat = new THREE.MeshStandardMaterial({ color: headHex, roughness: 0.7 });
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.24), skinMat);
      brow.position.set(0, 0.14, 0.36);
      const mane = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 0), hairMat);
      mane.scale.set(1.05, 0.78, 1.05); mane.position.set(0, 0.24, -0.08);
      const beard = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), hairMat);
      beard.scale.set(1.2, 0.9, 0.7); beard.position.set(0, -0.32, 0.32);
      const boneMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
      const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.78, 8), boneMat);
      bone.rotation.z = Math.PI / 2; bone.position.set(0, 0.44, 0.12);
      const bKnobL = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), boneMat); bKnobL.position.set(-0.39, 0.44, 0.12);
      const bKnobR = bKnobL.clone(); bKnobR.position.x = 0.39;
      r._charHeadCosm.add(brow, mane, beard, bone, bKnobL, bKnobR);
    }

    // =========================================================================
    // 3. RIGHT-HAND TOOLS — ANCHORED DIRECTLY INSIDE RIGHT HAND (0, -0.44, 0.04)
    // =========================================================================
    if (custom.rightHand && custom.rightHand !== 'none') {
      const grip = new THREE.Group();
      grip.position.set(0, -0.44, 0.04); // Exact center of right hand sphere!

      if (custom.rightHand === 'pickaxe') {
        grip.rotation.set(0.55, 0, -0.10);
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.05, 8), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 }));
        handle.position.y = 0.32;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.12), new THREE.MeshStandardMaterial({ color: eyeHex, emissive: eyeHex, emissiveIntensity: 0.55, metalness: 0.45, roughness: 0.2 }));
        head.position.y = 0.80;
        const tipL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), head.material); tipL.position.set(-0.42, 0.76, 0); tipL.rotation.z = 1.85;
        const tipR = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), head.material); tipR.position.set(0.42, 0.76, 0); tipR.rotation.z = -1.85;
        grip.add(handle, head, tipL, tipR);
      } else if (custom.rightHand === 'staff') {
        // WIZARD STAFF WITH REAL MULTI-LAYERED NEON BLOOM + POINT LIGHT!
        grip.rotation.set(0.20, 0, -0.05);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 1.90, 10), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 }));
        shaft.position.y = 0.52;
        // Ornate gold cradle around crystal tip
        const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.032, 8, 16), new THREE.MeshStandardMaterial({ color: trimHex, metalness: 0.75, roughness: 0.2 }));
        cradle.position.y = 1.54;
        // White-hot inner core
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        core.position.y = 1.54;
        // Glowing neon outer crystal
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.24, 0),
          new THREE.MeshBasicMaterial({ color: eyeHex, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        crystal.position.y = 1.54;
        // Soft inner + outer neon bloom halos
        const bloom1 = new THREE.Mesh(
          new THREE.SphereGeometry(0.38, 14, 12),
          new THREE.MeshBasicMaterial({ color: eyeHex, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        bloom1.position.y = 1.54;
        const bloom2 = new THREE.Mesh(
          new THREE.SphereGeometry(0.60, 14, 12),
          new THREE.MeshBasicMaterial({ color: eyeHex, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        bloom2.position.y = 1.54;
        // Real point light so the neon tip illuminates the wizard!
        const staffLight = new THREE.PointLight(eyeHex, 2.2, 4.8);
        staffLight.position.y = 1.54;
        grip.add(shaft, cradle, core, crystal, bloom1, bloom2, staffLight);
      } else if (custom.rightHand === 'halberd') {
        // SLEEK ELVEN GLAIVE — gripped cleanly in hand (zero floating!)
        grip.rotation.set(0.24, 0, -0.04);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.95, 8), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.55 }));
        pole.position.y = 0.50;
        const guard = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.18, 6), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.25 }));
        guard.position.y = 1.38;
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.58, 4), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.88, roughness: 0.15 }));
        blade.scale.set(0.35, 1.0, 1.35); blade.position.set(0, 1.68, 0.04);
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshBasicMaterial({ color: eyeHex }));
        gem.position.set(0, 1.44, 0.06);
        grip.add(pole, guard, blade, gem);
      } else if (custom.rightHand === 'axe') {
        // ORC RUNE BATTLE-AXE — gripped cleanly in hand (zero floating!)
        grip.rotation.set(0.45, 0, -0.08);
        const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 1.45, 8), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.75 }));
        haft.position.y = 0.42;
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8, roughness: 0.25 }));
        collar.position.y = 1.02;
        const bladeMat = new THREE.MeshStandardMaterial({ color: eyeHex, emissive: eyeHex, emissiveIntensity: 0.55, metalness: 0.7, roughness: 0.2 });
        const bladeF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.34), bladeMat); bladeF.position.set(0, 1.02, 0.20);
        const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.24), bladeMat); bladeB.position.set(0, 1.02, -0.16);
        grip.add(haft, collar, bladeF, bladeB);
      } else if (custom.rightHand === 'wrench') {
        grip.rotation.set(0.55, 0, -0.08);
        const wHandle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.86, 0.07), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.25 }));
        wHandle.position.y = 0.30;
        const wJaw = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.048, 8, 12, Math.PI * 1.45), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.72, roughness: 0.25 }));
        wJaw.position.y = 0.76;
        grip.add(wHandle, wJaw);
      } else if (custom.rightHand === 'hammer') {
        // CRO-MAGNON DRAGGING FLINT CLUB — angled downward & backward so it drags behind his hand!
        grip.rotation.set(1.28, 0.08, -0.16);
        const clubShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 1.22, 9), new THREE.MeshStandardMaterial({ color: 0x5c2e0e, roughness: 0.92 }));
        clubShaft.position.y = -0.46; // Extends DOWN/BACK from hand toward ground!
        const clubKnob = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 }));
        clubKnob.scale.set(1.05, 1.25, 1.05); clubKnob.position.y = -1.04;
        // Flint spikes embedded in the dragging club head
        const flintMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.20, 5), flintMat);
          sp.position.set(Math.cos(ang) * 0.20, -1.04, Math.sin(ang) * 0.20);
          sp.rotation.set(Math.sin(ang) * 1.4, 0, -Math.cos(ang) * 1.4);
          grip.add(sp);
        }
        grip.add(clubShaft, clubKnob);
      }

      r._charArmRCosm.add(grip);
    }

    // =========================================================================
    // 4. LEFT-HAND GEAR — ANCHORED DIRECTLY TO LEFT HAND / FOREARM
    // =========================================================================
    if (custom.leftHand === 'shield') {
      const shGrp = new THREE.Group();
      shGrp.position.set(-0.14, -0.30, 0.06);
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.72, 0.54), new THREE.MeshStandardMaterial({ color: trimHex, metalness: 0.35, roughness: 0.35 }));
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.58), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.65, roughness: 0.25 }));
      rim.position.y = 0.14;
      const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.10, 0), new THREE.MeshStandardMaterial({ color: eyeHex, emissive: eyeHex, emissiveIntensity: 0.75 }));
      boss.position.set(-0.06, 0, 0);
      shGrp.add(shield, rim, boss);
      r._charArmLCosm.add(shGrp);
    } else if (custom.leftHand === 'torch') {
      const tGrp = new THREE.Group();
      tGrp.position.set(0, -0.44, 0.04); // Exact center of left hand sphere!
      tGrp.rotation.set(0.42, 0, 0.10);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.72, 8), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }));
      stick.position.y = 0.26;
      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      flame.position.y = 0.66;
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      glow.position.y = 0.66;
      tGrp.add(stick, flame, glow);
      r._charArmLCosm.add(tGrp);
    }

    // Neon aura ring at feet
    const auraHex = AURA_COLORS[custom.aura];
    if (auraHex) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.74, 0.045, 8, 28),
        new THREE.MeshBasicMaterial({ color: auraHex, transparent: true, opacity: 0.88 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      r._charAuraCosm.add(ring);
    }

    const sc = Math.max(0.8, Math.min(1.25, parseFloat(custom.scale) || 1.0));
    r.root.scale.setScalar(sc);
  }

  function applyPlayerCharacter(charId, persist) {
    const mapped = LEGACY_CHAR_ALIAS[charId] || charId;
    const def = PLAYABLE_CHARACTERS.find((c) => c.id === mapped) || PLAYABLE_CHARACTERS[0];
    activeCharacterId = def.id;
    if (persist && !skipSaveOnUnload) {
      try { localStorage.setItem(CHAR_STORAGE_KEY, def.id); } catch (_) {}
    }
    const r = player && player.char;
    if (r) applyCharacterRig(r, def, getCharCustom(def.id));
    if (typeof refreshAgrarianClassVisuals === 'function') refreshAgrarianClassVisuals();
  }

  // Dedicated 3D Turntable Viewer for the Hero Class Showcase
  const charPreview = {
    renderer: null, scene: null, camera: null, rig: null, pedestal: null,
    rafId: 0, rotY: 0.35, dragging: false, lastX: 0,
  };

  function ensureCharPreview3D(canvasEl) {
    if (!canvasEl || typeof THREE === 'undefined') return;
    if (!charPreview.renderer) {
      charPreview.renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true });
      charPreview.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      charPreview.renderer.setSize(canvasEl.clientWidth || 260, 230, false);

      charPreview.scene = new THREE.Scene();
      charPreview.camera = new THREE.PerspectiveCamera(36, (canvasEl.clientWidth || 260) / 230, 0.1, 30);
      charPreview.camera.position.set(0, 1.55, 4.15);
      charPreview.camera.lookAt(0, 1.05, 0);

      charPreview.scene.add(new THREE.AmbientLight(0xffffff, 0.85));
      const key = new THREE.DirectionalLight(0xffffff, 1.15);
      key.position.set(3, 5, 4);
      charPreview.scene.add(key);
      const rim = new THREE.DirectionalLight(0x38bdf8, 0.75);
      rim.position.set(-3, 2, -3);
      charPreview.scene.add(rim);

      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.1, 0.16, 28),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.3 })
      );
      ped.position.y = -0.08;
      const pedRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.98, 0.03, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      pedRing.rotation.x = Math.PI / 2;
      pedRing.position.y = 0.01;
      charPreview.scene.add(ped, pedRing);
      charPreview.pedestal = pedRing;

      charPreview.rig = createRobot({ scale: 1.0 });
      charPreview.scene.add(charPreview.rig.root);

      canvasEl.addEventListener('pointerdown', (e) => {
        charPreview.dragging = true;
        charPreview.lastX = e.clientX;
        canvasEl.setPointerCapture(e.pointerId);
      });
      canvasEl.addEventListener('pointermove', (e) => {
        if (!charPreview.dragging) return;
        const dx = e.clientX - charPreview.lastX;
        charPreview.lastX = e.clientX;
        charPreview.rotY += dx * 0.015;
      });
      canvasEl.addEventListener('pointerup', () => { charPreview.dragging = false; });
      canvasEl.addEventListener('pointercancel', () => { charPreview.dragging = false; });
    } else if (charPreview.renderer.domElement !== canvasEl) {
      canvasEl.replaceWith(charPreview.renderer.domElement);
    }

    const w = charPreview.renderer.domElement.clientWidth || 260;
    charPreview.renderer.setSize(w, 230, false);
    charPreview.camera.aspect = w / 230;
    charPreview.camera.updateProjectionMatrix();

    updateCharPreviewRig();
    if (!charPreview.rafId) {
      const loop = () => {
        const isOpen = slopBackdrop && slopBackdrop.classList.contains('open') && slopCharsBody && !slopCharsBody.hidden;
        if (!isOpen) {
          charPreview.rafId = 0;
          return;
        }
        if (!charPreview.dragging) charPreview.rotY += 0.012;
        if (charPreview.rig) {
          charPreview.rig.root.rotation.y = charPreview.rotY;
          charPreview.rig.root.position.y = Math.sin(performance.now() * 0.003) * 0.04;
        }
        charPreview.renderer.render(charPreview.scene, charPreview.camera);
        charPreview.rafId = requestAnimationFrame(loop);
      };
      charPreview.rafId = requestAnimationFrame(loop);
    }
  }

  function updateCharPreviewRig() {
    if (!charPreview.rig) return;
    const def = PLAYABLE_CHARACTERS.find((c) => c.id === previewCharacterId) || PLAYABLE_CHARACTERS[0];
    const custom = getCharCustom(def.id);
    applyCharacterRig(charPreview.rig, def, custom);
    if (charPreview.pedestal) {
      charPreview.pedestal.material.color.setHex(cssHexToNum(custom.eye, def.colors.eye));
    }
  }

  const btnCharPick = document.getElementById('btn-char-pick');

  function makeSelectField(labelText, value, options, onChange) {
    const wrap = document.createElement('label');
    wrap.className = 'char-select-item';
    wrap.textContent = labelText;
    const sel = document.createElement('select');
    sel.className = 'char-select-el';
    options.forEach(([val, txt]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      if (val === value) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', () => onChange(sel.value));
    wrap.appendChild(sel);
    return wrap;
  }

  function makeColorField(labelText, value, onChange) {
    const wrap = document.createElement('label');
    wrap.className = 'char-color-item';
    wrap.textContent = labelText;
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.className = 'char-color-input';
    inp.value = value;
    inp.addEventListener('input', () => onChange(inp.value));
    wrap.appendChild(inp);
    return wrap;
  }

  function renderSlopCharsTab() {
    if (!slopCharsBody) return;
    const def = PLAYABLE_CHARACTERS.find((c) => c.id === previewCharacterId) || PLAYABLE_CHARACTERS[0];
    const custom = getCharCustom(def.id);
    const isEquipped = def.id === activeCharacterId;

    const updateCustomField = (key, val) => {
      charCustomMap[def.id] = Object.assign({}, getCharCustom(def.id), { [key]: val });
      saveCharCustomMap();
      updateCharPreviewRig();
      if (activeCharacterId === def.id) applyPlayerCharacter(def.id, false);
    };

    slopCharsBody.replaceChildren();

    const stageWrap = document.createElement('div');
    stageWrap.className = 'char-stage-wrap';

    const left = document.createElement('div');
    left.className = 'char-stage-left';

    const canvasSlot = charPreview.renderer ? charPreview.renderer.domElement : document.createElement('canvas');
    canvasSlot.id = 'char-preview-canvas';
    left.appendChild(canvasSlot);

    const nav = document.createElement('div');
    nav.className = 'char-stage-nav';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'hud-btn';
    prevBtn.textContent = '◀';
    prevBtn.addEventListener('click', () => {
      const idx = PLAYABLE_CHARACTERS.findIndex((c) => c.id === previewCharacterId);
      previewCharacterId = PLAYABLE_CHARACTERS[(idx - 1 + PLAYABLE_CHARACTERS.length) % PLAYABLE_CHARACTERS.length].id;
      renderSlopCharsTab();
    });
    const titleEl = document.createElement('div');
    titleEl.className = 'char-stage-title';
    titleEl.textContent = def.name;
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'hud-btn';
    nextBtn.textContent = '▶';
    nextBtn.addEventListener('click', () => {
      const idx = PLAYABLE_CHARACTERS.findIndex((c) => c.id === previewCharacterId);
      previewCharacterId = PLAYABLE_CHARACTERS[(idx + 1) % PLAYABLE_CHARACTERS.length].id;
      renderSlopCharsTab();
    });
    nav.append(prevBtn, titleEl, nextBtn);

    const descEl = document.createElement('div');
    descEl.className = 'char-stage-meta';
    descEl.textContent = `${def.desc} (Drag 3D hero to spin)`;

    const perkEl = document.createElement('div');
    perkEl.className = 'char-stage-perk';
    perkEl.textContent = `Class Perk: ${def.perkLabel}`;

    const equipBtn = document.createElement('button');
    equipBtn.type = 'button';
    equipBtn.className = isEquipped ? 'hud-btn shop-btn char-stage-equip' : 'hud-btn accent char-stage-equip';
    equipBtn.textContent = isEquipped ? '✓ Equipped Active Hero' : `Equip ${def.name}`;
    equipBtn.disabled = isEquipped;
    equipBtn.addEventListener('click', () => {
      applyPlayerCharacter(def.id, true);
      sfxUnlock();
      renderSlopTreeModal();
      renderSlopCharsTab();
    });

    left.append(nav, descEl, perkEl, equipBtn);

    const right = document.createElement('div');
    right.className = 'char-custom-panel';

    const rHead = document.createElement('div');
    rHead.className = 'char-custom-head';
    const rH3 = document.createElement('h3');
    rH3.textContent = `🎨 Customize ${def.name}`;
    const rActs = document.createElement('div');
    rActs.className = 'char-custom-acts';

    const randBtn = document.createElement('button');
    randBtn.type = 'button';
    randBtn.className = 'hud-btn';
    randBtn.textContent = '🎲 Randomize';
    randBtn.addEventListener('click', () => {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      const randHex = () => '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
      charCustomMap[def.id] = {
        body: randHex(),
        trim: randHex(),
        head: randHex(),
        eye: pick(['#22d3ee', '#f472b6', '#4ade80', '#facc15', '#a855f7', '#fb7185']),
        headgear: pick(['antenna', 'block_cap', 'dome_radar', 'wizard_hat', 'knight_crest', 'viking_helm', 'bone_crest', 'none']),
        rightHand: pick(['pickaxe', 'staff', 'halberd', 'axe', 'wrench', 'hammer', 'none']),
        leftHand: pick(['shield', 'torch', 'none']),
        aura: pick(['none', 'cyan', 'magenta', 'lime', 'gold']),
        scale: pick(['0.88', '1.0', '1.15']),
      };
      saveCharCustomMap();
      if (activeCharacterId === def.id) applyPlayerCharacter(def.id, false);
      sfxPickup(2);
      renderSlopCharsTab();
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'hud-btn';
    resetBtn.textContent = '↺ Defaults';
    resetBtn.addEventListener('click', () => {
      delete charCustomMap[def.id];
      saveCharCustomMap();
      if (activeCharacterId === def.id) applyPlayerCharacter(def.id, false);
      sfxDrop();
      renderSlopCharsTab();
    });
    rActs.append(randBtn, resetBtn);
    rHead.append(rH3, rActs);

    const colorRow = document.createElement('div');
    colorRow.className = 'char-color-row';
    colorRow.append(
      makeColorField('Body', custom.body, (v) => updateCustomField('body', v)),
      makeColorField('Trim', custom.trim, (v) => updateCustomField('trim', v)),
      makeColorField('Head', custom.head, (v) => updateCustomField('head', v)),
      makeColorField('Glow', custom.eye, (v) => updateCustomField('eye', v))
    );

    const selGrid = document.createElement('div');
    selGrid.className = 'char-select-grid';
    selGrid.append(
      makeSelectField('Headgear', custom.headgear, [
        ['antenna', '📡 Bot Antenna'],
        ['block_cap', '🧱 Voxel Cap'],
        ['dome_radar', '🛸 Astromech Dome'],
        ['wizard_hat', '🧙 Wizard Hat'],
        ['knight_crest', '🧝 Elven Circlet & Ears'],
        ['viking_helm', '🧌 Orc Tusks & War-Helm'],
        ['bone_crest', '🦴 Cro-Magnon Bone Crest'],
        ['none', '— None'],
      ], (v) => updateCustomField('headgear', v)),
      makeSelectField('Right Hand', custom.rightHand, [
        ['none', '— Empty'],
        ['wrench', '🔧 Salvage Wrench'],
        ['pickaxe', '⛏️ Crystal Pickaxe'],
        ['staff', '🪄 Compiler Staff'],
        ['halberd', '⚔️ Elven Glaive'],
        ['axe', '🪓 Rune Battle-Axe'],
        ['hammer', '🦴 Dragging Flint Club'],
      ], (v) => updateCustomField('rightHand', v)),
      makeSelectField('Left Hand', custom.leftHand, [
        ['none', '— Empty'],
        ['shield', '🛡️ Kite Shield'],
        ['torch', '🔥 Hearth Torch'],
      ], (v) => updateCustomField('leftHand', v)),
      makeSelectField('Neon Foot Aura', custom.aura, [
        ['none', '— Off'],
        ['cyan', '💠 Neon Cyan'],
        ['magenta', '🩷 Neon Magenta'],
        ['lime', '💚 Neon Lime'],
        ['gold', '✨ Neon Gold'],
      ], (v) => updateCustomField('aura', v)),
      makeSelectField('Hero Size', custom.scale, [
        ['0.88', 'Compact (0.88×)'],
        ['1.0', 'Standard (1.00×)'],
        ['1.15', 'Chonky (1.15×)'],
      ], (v) => updateCustomField('scale', v))
    );

    right.append(rHead, colorRow, selGrid);
    stageWrap.append(left, right);
    slopCharsBody.appendChild(stageWrap);

    const grid = document.createElement('div');
    grid.className = 'char-class-grid';
    PLAYABLE_CHARACTERS.forEach((ch) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'char-class-tile'
        + (ch.id === previewCharacterId ? ' is-viewing' : '')
        + (ch.id === activeCharacterId ? ' is-equipped' : '');
      const top = document.createElement('div');
      top.className = 'char-tile-top';
      const nm = document.createElement('span');
      nm.textContent = ch.name;
      const tg = document.createElement('span');
      tg.className = 'char-tile-tag';
      tg.textContent = ch.id === activeCharacterId ? '✓ ACTIVE' : ch.tag;
      top.append(nm, tg);
      const pk = document.createElement('div');
      pk.className = 'char-tile-perk';
      pk.textContent = ch.perkLabel;
      tile.append(top, pk);
      tile.addEventListener('click', () => {
        previewCharacterId = ch.id;
        sfxPickup(1);
        renderSlopCharsTab();
      });
      grid.appendChild(tile);
    });
    slopCharsBody.appendChild(grid);

    ensureCharPreview3D(canvasSlot);
  }

  function setSlopTab(which) {
    const map = {
      fantasy: [tabTreeFantasy, bodyFantasy],
      magic:   [tabTreeMagic,   bodyMagic],
      robot:   [tabTreeRobot,   bodyRobot],
      cromag:  [tabTreeCromag,  bodyCromag],
      chars:   [tabSlopChars,   slopCharsBody],
    };
    Object.entries(map).forEach(([k, [tabEl, bodyEl]]) => {
      if (bodyEl) bodyEl.hidden = (k !== which);
      if (tabEl) tabEl.classList.toggle('accent', k === which);
    });
    if (which === 'chars') renderSlopCharsTab();
  }

  if (tabTreeFantasy) tabTreeFantasy.addEventListener('click', () => setSlopTab('fantasy'));
  if (tabTreeMagic)   tabTreeMagic.addEventListener('click', () => setSlopTab('magic'));
  if (tabTreeRobot)   tabTreeRobot.addEventListener('click', () => setSlopTab('robot'));
  if (tabTreeCromag)  tabTreeCromag.addEventListener('click', () => setSlopTab('cromag'));
  if (tabSlopChars)   tabSlopChars.addEventListener('click', () => setSlopTab('chars'));
  if (btnCharPick && slopBackdrop) {
    btnCharPick.addEventListener('click', () => {
      previewCharacterId = activeCharacterId;
      renderSlopTreeModal();
      setSlopTab('chars');
      slopBackdrop.classList.add('open');
      renderSlopCharsTab();
    });
  }
  if (btnMineCobble) {
    btnMineCobble.addEventListener('click', () => {
      addSlopXp(1, 'Hammer Scrap-Bit');
      sfxPickup(1);
    });
  }

  applyPlayerCharacter(activeCharacterId, false);
  if (window.bitFactoryDebug) {
    window.bitFactoryDebug.setCharacter = (id) => { applyPlayerCharacter(id, true); return activeCharacterId; };
    window.bitFactoryDebug.characters = () => PLAYABLE_CHARACTERS.map((c) => c.id);
  }

  // =========================================================================
  // LV 9+ SALVAGE YARD & MECHATRONICS MACHINE BENCH (Persisted in localStorage)
  // =========================================================================
  const SALVAGE_STORAGE_KEY = 'bit_factory_salvage_v1';
  const SALVAGE_PARTS = {
    psu:         { id: 'psu',         name: '⚡ Power Supply',     cat: 'Electronics' },
    wires:       { id: 'wires',       name: '🧵 Power/Sig Wires',  cat: 'Electronics' },
    logic:       { id: 'logic',       name: '🧠 Logic Circuit',    cat: 'Electronics' },
    photodiode:  { id: 'photodiode',  name: '👁️ Photodiode',       cat: 'Sensor' },
    laser:       { id: 'laser',       name: '🔴 Laser Diode',      cat: 'Sensor' },
    limit:       { id: 'limit',       name: '🔘 Limit Switch',     cat: 'Sensor' },
    conveyor:    { id: 'conveyor',    name: '🎞️ Pulleys/Conveyor', cat: 'Drive' },
    dc_motor:    { id: 'dc_motor',    name: '⚙️ DC Motor',         cat: 'Drive' },
    motor_3ph:   { id: 'motor_3ph',   name: '🌀 3-Phase DC Motor', cat: 'Drive' },
    motor_enc:   { id: 'motor_enc',   name: '🎯 Encoded Motor',    cat: 'Drive' },
    air_ram:     { id: 'air_ram',     name: '💨 Air Ram',          cat: 'Actuator' },
    latch:       { id: 'latch',       name: '🔒 Latch',            cat: 'Actuator' },
    flap:        { id: 'flap',        name: '🚪 Swing Door/Flap',  cat: 'Actuator' },
    bungler:     { id: 'bungler',     name: '💥 Flux-Bungler 9000', cat: 'Block Changer' },
  };

  const SALVAGE_WRECK_TEMPLATES = [
    { id: 'arcade',  name: '🕹️ Dead Arcade Cabinet',   hp: 3, drops: ['psu', 'wires', 'logic', 'photodiode'] },
    { id: 'mule',    name: '🚜 Rusted Conveyor Mule',  hp: 3, drops: ['dc_motor', 'conveyor', 'limit', 'wires'] },
    { id: 'printer', name: '🖨️ Fried Laser Printer',   hp: 4, drops: ['laser', 'photodiode', 'motor_enc', 'latch'] },
    { id: 'press',   name: '🦾 Pneumatic Press Wreck', hp: 4, drops: ['air_ram', 'flap', 'limit', 'psu'] },
    { id: 'shred',   name: '🌀 3-Phase Factory Shred', hp: 4, drops: ['motor_3ph', 'psu', 'conveyor', 'logic'] },
    { id: 'bungle',  name: '☢️ Cursed Bungler Hulk',   hp: 5, drops: ['bungler', 'laser', 'air_ram', 'latch'] },
  ];

  const SALVAGE_BLUEPRINTS = [
    {
      id: 'lv9_belt', level: 9, name: 'Lv 9 · Scrap Belt Runner',
      desc: 'Wire PSU + Wires + DC Motor + Pulleys/Conveyor to haul scrap blocks automatically.',
      parts: ['psu', 'wires', 'dc_motor', 'conveyor'],
      cashReward: 250, xpReward: 25,
      perkLabel: '+10% Speed · +$250', perk: { speedMult: 1.10 },
    },
    {
      id: 'lv10_kicker', level: 10, name: 'Lv 10 · Pneumatic Auto-Kicker',
      desc: 'Block hits Limit Switch → trips Latch → fires Air Ram through the Swing Door/Flap.',
      parts: ['psu', 'wires', 'conveyor', 'limit', 'air_ram', 'latch', 'flap'],
      cashReward: 450, xpReward: 45,
      perkLabel: '+12% Cash · +$450', perk: { cashMult: 1.12 },
    },
    {
      id: 'lv11_laser', level: 11, name: 'Lv 11 · Laser Beam-Break Gate',
      desc: 'Laser Diode fires into Photodiode across the belt; Logic Circuit opens Swing Flap on match.',
      parts: ['psu', 'wires', 'laser', 'photodiode', 'logic', 'flap'],
      cashReward: 700, xpReward: 70,
      perkLabel: '+15% Slop XP · +$700', perk: { xpMult: 1.15 },
    },
    {
      id: 'lv12_bungler', level: 12, name: 'Lv 12 · Flux-Bungler 9000 Line',
      desc: 'Hold block with Latch, slam the Flux-Bungler 9000 to mutate bits, release on Limit Switch.',
      parts: ['psu', 'wires', 'conveyor', 'latch', 'bungler', 'limit'],
      cashReward: 1100, xpReward: 110,
      perkLabel: '+18% Cash · +$1,100', perk: { cashMult: 1.18 },
    },
    {
      id: 'lv13_3phase', level: 13, name: 'Lv 13 · 3-Phase Heavy Crusher',
      desc: 'Logic Circuit clocks A/B/C phases into the 3-Phase DC Motor to overdrive the Flux-Bungler.',
      parts: ['psu', 'wires', 'motor_3ph', 'logic', 'conveyor', 'bungler'],
      cashReward: 1600, xpReward: 160,
      perkLabel: '+20% Speed · +$1,600', perk: { speedMult: 1.20 },
    },
    {
      id: 'lv14_cnc', level: 14, name: 'Lv 14 · Encoded CNC Mega-Sorter',
      desc: 'Segmented (Encoded) Motor ticks into Logic Counter + Laser + Air Ram + Flux-Bungler 9000.',
      parts: ['psu', 'wires', 'motor_enc', 'laser', 'photodiode', 'air_ram', 'logic', 'bungler'],
      cashReward: 2500, xpReward: 260,
      perkLabel: '+25% All · +$2,500', perk: { speedMult: 1.15, cashMult: 1.25, xpMult: 1.20 },
    },
  ];

  const salvageState = {
    inv: {},
    installed: {},
    deployed: {},
    selectedBp: 'lv9_belt',
    wrecks: [],
    simRaf: 0,
    simT: 0,
  };

  function restockWrecks() {
    salvageState.wrecks = SALVAGE_WRECK_TEMPLATES.map((t) => ({
      id: t.id, name: t.name, maxHp: t.hp, hp: t.hp, drops: t.drops.slice(),
    }));
  }
  restockWrecks();

  try {
    const rawSav = localStorage.getItem(SALVAGE_STORAGE_KEY);
    if (rawSav) {
      const p = JSON.parse(rawSav);
      if (p && typeof p === 'object') {
        if (p.inv) salvageState.inv = p.inv;
        if (p.installed) salvageState.installed = p.installed;
        if (p.deployed) salvageState.deployed = p.deployed;
        if (p.selectedBp) salvageState.selectedBp = p.selectedBp;
      }
    }
  } catch (_) {}

  function saveSalvageState() {
    if (skipSaveOnUnload) return;
    try {
      localStorage.setItem(SALVAGE_STORAGE_KEY, JSON.stringify({
        inv: salvageState.inv,
        installed: salvageState.installed,
        deployed: salvageState.deployed,
        selectedBp: salvageState.selectedBp,
      }));
    } catch (_) {}
  }

  var salvageReady = true;
  function getSalvageBonuses() {
    if (!salvageReady) return { speedMult: 1, cashMult: 1, xpMult: 1 };
    let speedMult = 1, cashMult = 1, xpMult = 1;
    SALVAGE_BLUEPRINTS.forEach((bp) => {
      if (salvageState.deployed[bp.id] && bp.perk) {
        if (bp.perk.speedMult) speedMult *= bp.perk.speedMult;
        if (bp.perk.cashMult) cashMult *= bp.perk.cashMult;
        if (bp.perk.xpMult) xpMult *= bp.perk.xpMult;
      }
    });
    return { speedMult, cashMult, xpMult };
  }

  const salvageBackdrop = document.getElementById('salvage-backdrop');
  const btnSalvageYard = document.getElementById('btn-salvage-yard');
  const btnCloseSalvage = document.getElementById('btn-close-salvage');
  const tabSalvageYard = document.getElementById('tab-salvage-yard');
  const tabSalvageBench = document.getElementById('tab-salvage-bench');
  const salvageYardBody = document.getElementById('salvage-yard-body');
  const salvageBenchBody = document.getElementById('salvage-bench-body');
  const salvageInvStrip = document.getElementById('salvage-inv-strip');
  const salvageWreckGrid = document.getElementById('salvage-wreck-grid');
  const salvageBpList = document.getElementById('salvage-bp-list');
  const salvageSlotGrid = document.getElementById('salvage-slot-grid');
  const salvageBonusPill = document.getElementById('salvage-bonus-pill');
  const salvageSimCanvas = document.getElementById('salvage-sim-canvas');
  const btnSalvageStripAll = document.getElementById('btn-salvage-strip-all');
  const btnSalvageRestock = document.getElementById('btn-salvage-restock');
  const btnSalvageAutoSlot = document.getElementById('btn-salvage-autoslot');
  const btnSalvageDeploy = document.getElementById('btn-salvage-deploy');

  function getActiveBp() {
    return SALVAGE_BLUEPRINTS.find((b) => b.id === salvageState.selectedBp) || SALVAGE_BLUEPRINTS[0];
  }

  function renderSalvageInv() {
    if (!salvageInvStrip) return;
    salvageInvStrip.replaceChildren();
    Object.values(SALVAGE_PARTS).forEach((pt) => {
      const qty = salvageState.inv[pt.id] || 0;
      const chip = document.createElement('span');
      chip.className = 'salvage-part-chip' + (qty > 0 ? ' has-stock' : '');
      chip.textContent = `${pt.name} ×${qty}`;
      salvageInvStrip.appendChild(chip);
    });
    const depCount = SALVAGE_BLUEPRINTS.filter((b) => salvageState.deployed[b.id]).length;
    if (salvageBonusPill) salvageBonusPill.textContent = `${depCount}/${SALVAGE_BLUEPRINTS.length} Machines Deployed`;
  }

  function stripWreck(w) {
    if (w.hp <= 0) return;
    w.hp = 0;
    w.drops.forEach((pid) => {
      salvageState.inv[pid] = (salvageState.inv[pid] || 0) + 1;
    });
    addSlopXp(4, 'Salvage Wreck');
    saveSalvageState();
  }

  function renderSalvageWrecks() {
    if (!salvageWreckGrid) return;
    salvageWreckGrid.replaceChildren();
    salvageState.wrecks.forEach((w) => {
      const card = document.createElement('div');
      card.className = 'salvage-wreck-card' + (w.hp <= 0 ? ' is-stripped' : '');
      const head = document.createElement('div');
      head.className = 'salvage-wreck-head';
      const nm = document.createElement('span');
      nm.textContent = w.name;
      const hp = document.createElement('span');
      hp.className = 'salvage-wreck-hp';
      hp.textContent = w.hp > 0 ? `🔩 ${w.hp}/${w.maxHp} bolts` : '✓ STRIPPED';
      head.append(nm, hp);

      const drops = document.createElement('div');
      drops.className = 'salvage-wreck-drops';
      drops.textContent = 'Yields: ' + w.drops.map((id) => SALVAGE_PARTS[id].name).join(' · ');

      card.append(head, drops);
      if (w.hp > 0) {
        card.addEventListener('click', () => {
          w.hp -= 1;
          sfxPickup(w.maxHp - w.hp + 1);
          if (w.hp <= 0) {
            w.drops.forEach((pid) => { salvageState.inv[pid] = (salvageState.inv[pid] || 0) + 1; });
            addSlopXp(4, 'Salvage Wreck');
            sfxUnlock();
            saveSalvageState();
          }
          renderSalvageInv();
          renderSalvageWrecks();
          renderSalvageBench();
        });
      }
      salvageWreckGrid.appendChild(card);
    });
  }

  function renderSalvageBench() {
    const bp = getActiveBp();
    const inst = salvageState.installed[bp.id] || {};
    const isDep = Boolean(salvageState.deployed[bp.id]);

    if (salvageBpList) {
      salvageBpList.replaceChildren();
      SALVAGE_BLUEPRINTS.forEach((b) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'salvage-bp-btn'
          + (b.id === bp.id ? ' is-active' : '')
          + (salvageState.deployed[b.id] ? ' is-deployed' : '');
        const st = document.createElement('strong');
        st.textContent = (salvageState.deployed[b.id] ? '✓ ' : '') + b.name;
        const sp = document.createElement('span');
        sp.textContent = `${b.parts.length} parts · ${b.perkLabel}`;
        btn.append(st, sp);
        btn.addEventListener('click', () => {
          salvageState.selectedBp = b.id;
          saveSalvageState();
          renderSalvageBench();
        });
        salvageBpList.appendChild(btn);
      });
    }

    const tEl = document.getElementById('salvage-bp-title');
    const dEl = document.getElementById('salvage-bp-desc');
    const pEl = document.getElementById('salvage-bp-perk');
    if (tEl) tEl.textContent = bp.name;
    if (dEl) dEl.textContent = bp.desc;
    if (pEl) pEl.textContent = isDep ? `✓ LIVE · ${bp.perkLabel}` : bp.perkLabel;

    let installedCount = 0;
    if (salvageSlotGrid) {
      salvageSlotGrid.replaceChildren();
      bp.parts.forEach((pid) => {
        const pt = SALVAGE_PARTS[pid];
        const ok = isDep || Boolean(inst[pid]);
        if (ok) installedCount++;
        const stock = salvageState.inv[pid] || 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'salvage-slot-btn' + (ok ? ' is-installed' : (stock <= 0 ? ' is-missing' : ''));
        const nm = document.createElement('span');
        nm.textContent = (ok ? '✓ ' : '+ ') + pt.name;
        const sub = document.createElement('span');
        sub.className = 'salvage-slot-sub';
        sub.textContent = ok ? `${pt.cat} · Wired` : (stock > 0 ? `Click to slot (${stock} in bag)` : 'Strip junk to find');
        btn.append(nm, sub);
        if (!ok && stock > 0) {
          btn.addEventListener('click', () => {
            salvageState.inv[pid] = Math.max(0, (salvageState.inv[pid] || 0) - 1);
            if (!salvageState.installed[bp.id]) salvageState.installed[bp.id] = {};
            salvageState.installed[bp.id][pid] = true;
            sfxPickup(3);
            saveSalvageState();
            renderSalvageInv();
            renderSalvageBench();
          });
        }
        salvageSlotGrid.appendChild(btn);
      });
    }

    if (btnSalvageDeploy) {
      const ready = !isDep && installedCount === bp.parts.length;
      btnSalvageDeploy.disabled = !ready;
      btnSalvageDeploy.textContent = isDep ? '✓ Deployed in Factory' : '⚡ Power On & Deploy';
    }
  }

  function drawSalvageSim() {
    if (!salvageSimCanvas) return;
    const isOpen = salvageBackdrop && salvageBackdrop.classList.contains('open') && salvageBenchBody && !salvageBenchBody.hidden;
    if (!isOpen) {
      salvageState.simRaf = 0;
      return;
    }
    const ctx = salvageSimCanvas.getContext('2d');
    const W = salvageSimCanvas.width;
    const H = salvageSimCanvas.height;
    salvageState.simT += 0.025;
    const t = salvageState.simT;
    const bp = getActiveBp();
    const isDep = Boolean(salvageState.deployed[bp.id]);
    const inst = salvageState.installed[bp.id] || {};
    const has = (pid) => isDep || Boolean(inst[pid]);

    ctx.fillStyle = '#060b16';
    ctx.fillRect(0, 0, W, H);

    // Subtle workbench grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const powered = has('psu') && has('wires');
    const beltOn = powered && (has('conveyor') || has('dc_motor') || has('motor_3ph') || has('motor_enc'));

    // PSU + Power Wire rail
    ctx.fillStyle = has('psu') ? '#b45309' : '#1e293b';
    ctx.fillRect(14, 14, 74, 34);
    ctx.strokeStyle = has('psu') ? '#fbbf24' : '#475569';
    ctx.strokeRect(14, 14, 74, 34);
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('⚡ PSU 24V', 22, 35);

    if (has('wires')) {
      ctx.strokeStyle = powered ? '#f59e0b' : '#64748b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(88, 31);
      ctx.lineTo(W - 24, 31);
      ctx.stroke();
    }

    // Logic Circuit box
    if (bp.parts.includes('logic')) {
      const on = has('logic') && powered;
      ctx.fillStyle = on ? '#1e1b4b' : '#1e293b';
      ctx.fillRect(110, 14, 108, 34);
      ctx.strokeStyle = on ? '#38bdf8' : '#475569';
      ctx.strokeRect(110, 14, 108, 34);
      ctx.fillStyle = on ? '#bae6fd' : '#64748b';
      ctx.fillText(on ? `🧠 LOGIC ${(Math.floor(t * 2) % 8).toString(2).padStart(3, '0')}` : '🧠 LOGIC (OFF)', 117, 35);
    }

    // Pulleys & Conveyor belt
    const beltY = 148;
    ctx.fillStyle = has('conveyor') ? '#1e293b' : '#0f172a';
    ctx.fillRect(36, beltY, W - 72, 20);
    ctx.strokeStyle = beltOn ? '#38bdf8' : '#475569';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, beltY, W - 72, 20);

    // Pulleys
    [46, W - 46].forEach((px) => {
      ctx.save();
      ctx.translate(px, beltY + 10);
      if (beltOn) ctx.rotate(t * (has('motor_3ph') ? 4.5 : 2.5));
      ctx.fillStyle = '#334155';
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = beltOn ? '#38bdf8' : '#64748b';
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke();
      ctx.restore();
    });

    // Motor badge
    const motorType = bp.parts.includes('motor_enc') ? 'motor_enc' : (bp.parts.includes('motor_3ph') ? 'motor_3ph' : 'dc_motor');
    const motorOn = has(motorType) && powered;
    ctx.fillStyle = motorOn ? '#0f766e' : '#1e293b';
    ctx.fillRect(22, 174, 155, 24);
    ctx.strokeStyle = motorOn ? '#2dd4bf' : '#475569';
    ctx.strokeRect(22, 174, 155, 24);
    ctx.fillStyle = '#f0fdfa';
    const mLbl = motorType === 'motor_enc' ? `🎯 ENCODED T:${Math.floor(t * 10) % 64}` : (motorType === 'motor_3ph' ? `🌀 3-PHASE Φ${(Math.floor(t * 6) % 3) + 1}` : '⚙️ DC MOTOR');
    ctx.fillText(motorOn ? mLbl : `${mLbl} (OFF)`, 30, 190);

    // Moving block on conveyor
    const bx = beltOn ? (56 + ((t * (has('motor_3ph') ? 95 : 62)) % (W - 130))) : 120;
    const beamHit = Math.abs(bx - 190) < 22;
    const bungled = has('bungler') && powered && bx > 280;
    const limitHit = Math.abs(bx - 395) < 22;

    // Laser Diode + Photodiode beam
    if (bp.parts.includes('laser') || bp.parts.includes('photodiode')) {
      const lOn = has('laser') && powered;
      const pOn = has('photodiode') && powered;
      ctx.fillStyle = lOn ? '#dc2626' : '#334155';
      ctx.fillRect(182, 56, 16, 16);
      ctx.fillStyle = pOn ? (beamHit ? '#4ade80' : '#0284c7') : '#334155';
      ctx.fillRect(182, 174, 16, 16);
      if (lOn) {
        ctx.strokeStyle = beamHit ? 'rgba(248, 113, 113, 0.35)' : '#ef4444';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(190, 72); ctx.lineTo(190, beamHit ? 124 : 174); ctx.stroke();
      }
      ctx.fillStyle = '#fca5a5';
      ctx.fillText(beamHit ? '👁️ BEAM=1' : '🔴 LASER', 162, 52);
    }

    // Flux-Bungler 9000 (Block Changer!)
    if (bp.parts.includes('bungler')) {
      const bOn = has('bungler') && powered;
      const stampY = (bOn && Math.abs(bx - 285) < 28) ? 102 : 76;
      ctx.fillStyle = bOn ? '#6d28d9' : '#1e293b';
      ctx.fillRect(256, stampY, 64, 34);
      ctx.strokeStyle = bOn ? '#f472b6' : '#475569';
      ctx.strokeRect(256, stampY, 64, 34);
      ctx.fillStyle = '#fae8ff';
      ctx.fillText('BUNGLER', 264, stampY + 21);
    }

    // Latch + Limit Switch + Air Ram + Swing Flap
    if (bp.parts.includes('limit')) {
      ctx.fillStyle = (has('limit') && limitHit) ? '#22d3ee' : '#475569';
      ctx.fillRect(390, 128, 12, 18);
      ctx.fillStyle = '#bae6fd';
      ctx.fillText('🔘 LIM', 378, 122);
    }
    if (bp.parts.includes('air_ram')) {
      const fire = has('air_ram') && powered && (limitHit || bx > 380);
      ctx.fillStyle = '#334155';
      ctx.fillRect(425, 58, 22, 34);
      ctx.fillStyle = fire ? '#38bdf8' : '#94a3b8';
      ctx.fillRect(432, 92, 8, fire ? 44 : 14);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText('💨 RAM', 418, 52);
    }
    if (bp.parts.includes('flap') || bp.parts.includes('latch')) {
      const open = (has('flap') || has('latch')) && powered && bx > 360;
      ctx.save();
      ctx.translate(465, beltY);
      ctx.rotate(open ? -0.55 : 0);
      ctx.fillStyle = open ? '#4ade80' : '#f59e0b';
      ctx.fillRect(0, -6, 38, 8);
      ctx.restore();
      ctx.fillStyle = '#fde68a';
      ctx.fillText(open ? '🚪 FLAP OPEN' : '🔒 LATCH', 442, 186);
    }

    // Draw the block itself
    ctx.fillStyle = bungled ? '#c026d3' : '#22c55e';
    ctx.fillRect(bx - 14, beltY - 26, 28, 24);
    ctx.strokeStyle = bungled ? '#f5d0fe' : '#bbf7d0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx - 14, beltY - 26, 28, 24);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(bungled ? 'FF' : '01', bx - 7, beltY - 10);

    salvageState.simRaf = requestAnimationFrame(drawSalvageSim);
  }

  function setSalvageTab(which) {
    if (salvageYardBody) salvageYardBody.hidden = (which !== 'yard');
    if (salvageBenchBody) salvageBenchBody.hidden = (which !== 'bench');
    if (tabSalvageYard) tabSalvageYard.classList.toggle('accent', which === 'yard');
    if (tabSalvageBench) tabSalvageBench.classList.toggle('accent', which === 'bench');
    if (which === 'bench') {
      renderSalvageBench();
      if (!salvageState.simRaf) salvageState.simRaf = requestAnimationFrame(drawSalvageSim);
    }
  }

  if (btnSalvageYard && salvageBackdrop) {
    btnSalvageYard.addEventListener('click', () => {
      renderSalvageInv();
      renderSalvageWrecks();
      renderSalvageBench();
      salvageBackdrop.classList.add('open');
      if (salvageBenchBody && !salvageBenchBody.hidden && !salvageState.simRaf) {
        salvageState.simRaf = requestAnimationFrame(drawSalvageSim);
      }
    });
  }
  if (btnCloseSalvage && salvageBackdrop) {
    btnCloseSalvage.addEventListener('click', () => salvageBackdrop.classList.remove('open'));
  }
  if (salvageBackdrop) {
    salvageBackdrop.addEventListener('click', (e) => { if (e.target === salvageBackdrop) salvageBackdrop.classList.remove('open'); });
  }
  if (tabSalvageYard) tabSalvageYard.addEventListener('click', () => setSalvageTab('yard'));
  if (tabSalvageBench) tabSalvageBench.addEventListener('click', () => setSalvageTab('bench'));
  if (btnSalvageStripAll) {
    btnSalvageStripAll.addEventListener('click', () => {
      let any = false;
      salvageState.wrecks.forEach((w) => { if (w.hp > 0) { stripWreck(w); any = true; } });
      if (any) sfxUnlock();
      renderSalvageInv();
      renderSalvageWrecks();
      renderSalvageBench();
    });
  }
  if (btnSalvageRestock) {
    btnSalvageRestock.addEventListener('click', () => {
      restockWrecks();
      sfxPickup(2);
      renderSalvageWrecks();
    });
  }
  if (btnSalvageAutoSlot) {
    btnSalvageAutoSlot.addEventListener('click', () => {
      const bp = getActiveBp();
      if (salvageState.deployed[bp.id]) return;
      if (!salvageState.installed[bp.id]) salvageState.installed[bp.id] = {};
      let slotted = 0;
      bp.parts.forEach((pid) => {
        if (!salvageState.installed[bp.id][pid] && (salvageState.inv[pid] || 0) > 0) {
          salvageState.inv[pid] -= 1;
          salvageState.installed[bp.id][pid] = true;
          slotted++;
        }
      });
      if (slotted > 0) {
        sfxPickup(4);
        saveSalvageState();
        renderSalvageInv();
        renderSalvageBench();
      }
    });
  }
  if (btnSalvageDeploy) {
    btnSalvageDeploy.addEventListener('click', () => {
      const bp = getActiveBp();
      if (salvageState.deployed[bp.id]) return;
      const inst = salvageState.installed[bp.id] || {};
      if (!bp.parts.every((pid) => inst[pid])) return;
      salvageState.deployed[bp.id] = true;
      state.cash = (state.cash || 0) + bp.cashReward;
      state.totalEarned = (state.totalEarned || 0) + bp.cashReward;
      addSlopXp(bp.xpReward, bp.name);
      sfxUnlock();
      saveSalvageState();
      if (typeof updateHUD === 'function') updateHUD();
      renderSalvageInv();
      renderSalvageBench();
      renderSlopTreeModal();
    });
  }


  // =========================================================================
  // SENTRY IN-GAME BUG REPORTER INTEGRATION (State Dump + Live WebGL Capture)
  // =========================================================================
  if (window.BitCrushSentry) {
    window.BitCrushSentry.init({
      game: 'bit_factory',
      release: 'bit_factory@20261231.504',
    });

    window.BitCrushSentry.registerStateProvider(() => {
      const curIsl = ISLANDS[state.curIslandId] || ISLANDS[0];
      const openModalEl = document.querySelector('.modal-overlay.open');
      const activeModal = openModalEl ? openModalEl.id : null;
      const repairTitleEl = document.getElementById('repair-title');
      const brokenMachines = [];
      const currentMachines = [];
      (machines || []).forEach((m) => {
        if (!m) return;
        const isFault = Boolean(m.broken || m.sabotaged || m.faulted);
        if (isFault) {
          brokenMachines.push({
            id: m.id,
            name: m.name || m.label || m.kind || 'machine',
            islandId: m.islandId,
            kind: m.kind,
          });
        }
        if (m.islandId === state.curIslandId) {
          currentMachines.push({
            id: m.id,
            name: m.name || m.label || m.kind || 'machine',
            kind: m.kind,
            broken: isFault,
            progress: typeof m.progress === 'number' ? Number(m.progress.toFixed(2)) : undefined,
          });
        }
      });

      const sectorSummary = (typeof MEMORY_SECTORS !== 'undefined' && Array.isArray(MEMORY_SECTORS))
        ? MEMORY_SECTORS.map((s) => ({
            id: s.id,
            name: s.name,
            down: Boolean(s.isDown),
            faultIsland: s.faultIslandId != null ? s.faultIslandId : null,
            widgetsBuilt: s.widgetsBuilt || 0,
          }))
        : [];

      const curSectorObj = sectorSummary.find((s) => {
        const rawSec = (typeof MEMORY_SECTORS !== 'undefined') ? MEMORY_SECTORS.find((x) => x.id === s.id) : null;
        return rawSec && Array.isArray(rawSec.islands) && rawSec.islands.includes(state.curIslandId);
      });

      return {
        currentLevel: state.curIslandId,
        currentLevelName: curIsl ? curIsl.name : 'unknown',
        currentSector: curSectorObj ? curSectorObj.id : '0x00',
        cash: Math.round(state.cash || 0),
        piggyBank: typeof personalBank !== 'undefined' && personalBank ? Math.round(personalBank.cash || 0) : 0,
        character: activeCharacterId,
        inMech: Boolean(player && player.inMech),
        carryingCount: player && Array.isArray(player.carrying) ? player.carrying.length : 0,
        playerPos: player ? {
          x: Number((player.x || 0).toFixed(2)),
          z: Number((player.z || 0).toFixed(2)),
        } : null,
        activeModal,
        repairModalTitle: (activeModal === 'repair-backdrop' && repairTitleEl) ? repairTitleEl.textContent : null,
        brokenMachinesCount: brokenMachines.length,
        brokenMachines: brokenMachines.slice(0, 20),
        currentLevelMachines: currentMachines.slice(0, 25),
        slopTree: typeof slopState !== 'undefined' ? {
          level: slopState.level,
          xp: slopState.xp,
          branches: slopState.branches,
          enchants: slopState.enchants,
          todIdx: slopState.todIdx,
        } : null,
        sectors: sectorSummary,
        storageKeysCount: (() => { try { return localStorage.length; } catch (_) { return -1; } })(),
      };
    });

    window.BitCrushSentry.registerScreenshotProvider(() => {
      try {
        // Render fresh WebGL frame synchronously before readback (avoids blank canvas)
        renderer.render(scene, camera);
        const src = renderer.domElement;
        if (!src || !src.width || !src.height) return null;
        const maxW = 1280;
        const scale = Math.min(1, maxW / src.width);
        const w = Math.max(1, Math.round(src.width * scale));
        const h = Math.max(1, Math.round(src.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d');
        ctx.drawImage(src, 0, 0, w, h);

        // Stamp crisp telemetry bar at bottom of screenshot for quick triage
        const curIsl = ISLANDS[state.curIslandId] || ISLANDS[0];
        const openModalEl = document.querySelector('.modal-overlay.open');
        const barH = 30;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
        ctx.fillRect(0, h - barH, w, barH);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 13px monospace';
        const stamp = `BIT FACTORY | LVL ${state.curIslandId} (${curIsl ? curIsl.name : '?'}) | $${Math.round(state.cash || 0).toLocaleString()} | Hero: ${activeCharacterId} | Modal: ${openModalEl ? openModalEl.id : 'none'} | ${new Date().toISOString()}`;
        ctx.fillText(stamp.slice(0, 150), 10, h - 10);

        const dataUrl = off.toDataURL('image/jpeg', 0.8);
        return { dataUrl, mime: 'image/jpeg', filename: 'screenshot.jpg' };
      } catch (_) {
        return null;
      }
    });

    if (window.bitFactoryDebug) {
      window.bitFactoryDebug.reportBug = (msg, opts) => window.reportBug(msg, opts);
    }
  }


  /* =========================================================================
     AGRARIAN PREHISTORIC ERA (LVL 9-16) — STARDEW × CIVILIZATION ENGINE
     Real 5-Stage Soil/Crop Lifecycle (Fallow -> Tilled -> Planted -> Watered
     -> Fertilized -> Ripe), Stamina & Hut Rest, Granary & Market, Population
     Workforce Roles, 6-Tech Civ Tree, Dynamic Weather & 3 Class Beast Routes
     ========================================================================= */
  const AGRARIAN_SAVE_KEY = 'bit_factory_agrarian_v2';

  const AGRARIAN_CROPS = {
    carrots:        { id: 'carrots',        name: 'Carrots',        icon: '🥕', islandId: 11, lvl: 9,  growSec: 9.0,  baseVal: 1800,  color: 0xf97316, leaf: 0x22c55e, shape: 'carrot',  machine: 'Wooden Root-Digger' },
    potatoes:       { id: 'potatoes',       name: 'Potatoes',       icon: '🥔', islandId: 12, lvl: 10, growSec: 10.0, baseVal: 2800,  color: 0xd97706, leaf: 0x65a30d, shape: 'spud',    machine: 'Flint Spud-Tiller' },
    wheat:          { id: 'wheat',          name: 'Wheat',          icon: '🌾', islandId: 13, lvl: 11, growSec: 11.0, baseVal: 4200,  color: 0xfacc15, leaf: 0xa16207, shape: 'wheat',   machine: 'Stone Grain-Thresher' },
    sweet_potatoes: { id: 'sweet_potatoes', name: 'Sweet Potatoes', icon: '🍠', islandId: 14, lvl: 12, growSec: 12.0, baseVal: 6400,  color: 0xc2410c, leaf: 0x16a34a, shape: 'yam',     machine: 'Bamboo Ridge-Shaker' },
    taro:           { id: 'taro',           name: 'Taro',           icon: '🌿', islandId: 15, lvl: 13, growSec: 13.0, baseVal: 9500,  color: 0x14b8a6, leaf: 0x15803d, shape: 'taro',    machine: 'Lagoon Paddle-Wheel' },
    corn:           { id: 'corn',           name: 'Corn',           icon: '🌽', islandId: 16, lvl: 14, growSec: 14.0, baseVal: 14000, color: 0xfde047, leaf: 0x4d7c0f, shape: 'corn',    machine: 'Timber Husk-Crusher' },
    maize:          { id: 'maize',          name: 'Maize',          icon: '🌾', islandId: 17, lvl: 15, growSec: 15.0, baseVal: 20500, color: 0xea580c, leaf: 0xca8a04, shape: 'maize',   machine: 'Sun-Stone Maize Mill' },
    beans:          { id: 'beans',          name: 'Beans',          icon: '🫘', islandId: 18, lvl: 16, growSec: 16.0, baseVal: 30000, color: 0x10b981, leaf: 0x059669, shape: 'beans',   machine: 'Primeval Vine-Reel' },
  };
  const AGRARIAN_CROP_LIST = Object.values(AGRARIAN_CROPS);

  const AGRARIAN_TECHS = [
    { id: 'irrigation',  name: 'Bamboo Irrigation',   icon: '🌊', sciCost: 8,   desc: 'Bamboo channels automatically hydrate dry planted plots every cycle.' },
    { id: 'rotation',    name: 'Crop Rotation',       icon: '🌱', sciCost: 16,  desc: '+40% crop harvest value & +1 extra seed returned per harvest.' },
    { id: 'terracing',   name: 'Terraced Clearing',   icon: '🔥', sciCost: 26,  desc: 'Your farming tool hits multiple nearby plots in an AoE sweep!' },
    { id: 'granary',     name: 'Clay Granary',        icon: '🏺', sciCost: 40,  desc: '+35% Market sell prices & lowers Food cost to grow Population.' },
    { id: 'wheel',       name: 'Prehistoric Wheel',   icon: '🛞', sciCost: 60,  desc: 'Villager Farmers, Irrigators & Beasts work 2× faster across all 8 villages.' },
    { id: 'calendar',    name: 'Megalithic Calendar', icon: '🗿', sciCost: 90,  desc: 'Boosts Golden Harvest Market to +100% & extends Monsoon Rain!' },
  ];

  const AGRARIAN_WEATHERS = [
    { id: 'sunlit',  label: '☀️ Sunlit Dry',     marketMult: 1.0, growMult: 1.0,  autoWater: false, dur: 42 },
    { id: 'monsoon', label: '🌧️ Monsoon Rain',   marketMult: 1.0, growMult: 1.35, autoWater: true,  dur: 34 },
    { id: 'harvest', label: '🌤️ Golden Harvest', marketMult: 1.4, growMult: 1.15, autoWater: false, dur: 38 },
  ];

  // 3 Class-Specific Plow / Beast / Tech Upgrade Routes
  const AGRARIAN_ROUTES = {
    tech: {
      id: 'tech',
      label: '⚙️ Normal Tech Route (Robot / Magic)',
      badge: '⚙️ Tech Route',
      hint: 'Robot & Magic classes evolve from Human Plow → Livestock → Steam & Diesel Tractors → Combine Harvester!',
      tiers: [
        { id: 'human_plow',     name: 'Human Plow',       icon: '🧑‍🌾', cost: 0,       speed: 1.0, yield: 1.0,  aoe: 1, workSec: 0,   color: 0x94a3b8, kind: 'plow',    desc: 'Hand-carved wooden plow. Plow, Plant, Water & Harvest tiles with [SPACE]!' },
        { id: 'donkey_mule',    name: 'Donkey / Mule',    icon: '🫏', cost: 18000,   speed: 1.3, yield: 1.4,  aoe: 1, workSec: 5.0, color: 0x78716c, kind: 'quad',    desc: 'Pack mule helps tend plots & cuts Stamina drain by 20%.' },
        { id: 'oxen',           name: 'Oxen Team',        icon: '🐂', cost: 48000,   speed: 1.7, yield: 2.0,  aoe: 2, workSec: 3.8, color: 0x92400e, kind: 'quad',    desc: 'Heavy horned oxen unlock 2-plot AoE plowing & faster tending.' },
        { id: 'draft_horse',    name: 'Draft Horse',      icon: '🐎', cost: 110000,  speed: 2.2, yield: 2.9,  aoe: 2, workSec: 2.8, color: 0xb45309, kind: 'quad',    desc: 'Swift savanna draft stallion doubles field turnaround.' },
        { id: 'steam_tractor',  name: 'Steam Tractor',    icon: '🚂', cost: 260000,  speed: 3.0, yield: 4.2,  aoe: 3, workSec: 2.0, color: 0x475569, kind: 'tractor', desc: 'Iron boiler sweeps 3 plots at once & auto-tends across villages.' },
        { id: 'diesel_tractor', name: 'Diesel Tractor',   icon: '🚜', cost: 620000,  speed: 4.2, yield: 6.4,  aoe: 4, workSec: 1.3, color: 0x16a34a, kind: 'tractor', desc: 'Turbo diesel rig plows, waters & harvests 4 plots in one pass.' },
        { id: 'combine',        name: 'Combine Harvester',icon: '⚙️', cost: 1450000, speed: 6.0, yield: 10.5, aoe: 6, workSec: 0.8, color: 0xeab308, kind: 'combine', desc: 'Apex rotary combine sweeps entire 6-plot villages in a single action!' },
      ],
      husbandry: [
        { id: 'h_fowl',   name: 'Jungle Fowl Coop',    icon: '🐓', cost: 15000,  income: 420,   compostSec: 14, fertBonus: 0.15, desc: 'Tropical hens produce steady coin & soil compost.' },
        { id: 'h_goat',   name: 'Savanna Goat Pen',    icon: '🐐', cost: 45000,  income: 1250,  compostSec: 10, fertBonus: 0.30, desc: 'Grazing goats supply milk & rich manure for plots.' },
        { id: 'h_cow',    name: 'Dairy Cow Barn',      icon: '🐄', cost: 125000, income: 3400,  compostSec: 7,  fertBonus: 0.50, desc: 'Thatched dairy barn outputs big cash & fast compost.' },
        { id: 'h_ranch',  name: 'Draft Stock Ranch',   icon: '🐴', cost: 340000, income: 9200,  compostSec: 5,  fertBonus: 0.80, desc: 'Breeds tireless farm stock for massive village output.' },
        { id: 'h_biobarn',name: 'Automated Bio-Barn',  icon: '🏭', cost: 880000, income: 24000, compostSec: 3,  fertBonus: 1.25, desc: 'Solar-fed livestock habitat floods your granaries with compost.' },
      ],
    },
    cromag: {
      id: 'cromag',
      label: '🦴 Cro-Magnon Dinosaur Route',
      badge: '🦖 Cro-Magnon Route',
      hint: 'Cro-Magnon tames prehistoric giants: Human Plow → Livestock → Triceratops → T-Rex → Brontosaurus!',
      tiers: [
        { id: 'human_plow',   name: 'Human Plow',    icon: '🦴', cost: 0,       speed: 1.0, yield: 1.0,  aoe: 1, workSec: 0,   color: 0x94a3b8, kind: 'plow',   desc: 'Bone-tipped wooden plow. Plow, Plant, Water & Harvest tiles with [SPACE]!' },
        { id: 'donkey_mule',  name: 'Donkey / Mule', icon: '🫏', cost: 18000,   speed: 1.3, yield: 1.4,  aoe: 1, workSec: 5.0, color: 0x78716c, kind: 'quad',   desc: 'Tamed pack mule helps tend plots & cuts Stamina drain.' },
        { id: 'oxen',         name: 'Oxen Team',     icon: '🐂', cost: 48000,   speed: 1.7, yield: 2.0,  aoe: 2, workSec: 3.8, color: 0x92400e, kind: 'quad',   desc: 'Aurochs oxen yoke cuts 2-plot AoE trenches.' },
        { id: 'draft_horse',  name: 'Draft Horse',   icon: '🐎', cost: 110000,  speed: 2.2, yield: 2.9,  aoe: 2, workSec: 2.8, color: 0xb45309, kind: 'quad',   desc: 'Steppe draft steed races across savanna crop rows.' },
        { id: 'triceratops',  name: 'Triceratops',   icon: '🦕', cost: 260000,  speed: 3.1, yield: 4.5,  aoe: 3, workSec: 1.9, color: 0x15803d, kind: 'trike',  desc: 'Three-horned frill bulldozes 3 plots at once!' },
        { id: 'trex',         name: 'T-Rex',         icon: '🦖', cost: 620000,  speed: 4.4, yield: 6.8,  aoe: 4, workSec: 1.2, color: 0xb91c1c, kind: 'trex',   desc: 'Apex tyrant lizard guards fields & sweeps 4 plots in a roar.' },
        { id: 'brontosaurus', name: 'Brontosaurus',  icon: '🦕', cost: 1450000, speed: 6.4, yield: 11.2, aoe: 6, workSec: 0.75,color: 0x0d9488, kind: 'bronto', desc: 'Colossal long-neck shakes canopy crops & tends entire villages!' },
      ],
      husbandry: [
        { id: 'h_compy',  name: 'Compy Hatchery',     icon: '🥚', cost: 15000,  income: 450,   compostSec: 13, fertBonus: 0.16, desc: 'Chirping mini-dinos eat pests & produce jungle compost.' },
        { id: 'h_raptor', name: 'Raptor Flock Pen',   icon: '🦖', cost: 45000,  income: 1350,  compostSec: 9,  fertBonus: 0.32, desc: 'Swift pack-hunters herd wild stock for coin & compost.' },
        { id: 'h_stego',  name: 'Stegosaurus Corral', icon: '🦕', cost: 125000, income: 3600,  compostSec: 6.5,fertBonus: 0.55, desc: 'Spiked herbivores churn rich prehistoric compost nonstop.' },
        { id: 'h_ankylo', name: 'Ankylosaurus Yard',  icon: '🛡️', cost: 340000, income: 9800,  compostSec: 4.5,fertBonus: 0.85, desc: 'Club-tailed tanks crush limestone into mineral-rich soil.' },
        { id: 'h_titano', name: 'Titanosaur Herd',    icon: '🌋', cost: 880000, income: 25500, compostSec: 2.8,fertBonus: 1.35, desc: 'Thunder-lizard sanctuary floods all 8 islands with fertility.' },
      ],
    },
    fantasy: {
      id: 'fantasy',
      label: '🧌 High Fantasy Elf / Orc Route',
      badge: '🧌 Elf / Orc Route',
      hint: 'High Fantasy Elves & Orcs command giant kin: Human Plow → Livestock → Cave Troll → Mountain Troll → Rock Giant!',
      tiers: [
        { id: 'human_plow',     name: 'Human Plow',     icon: '⚔️', cost: 0,       speed: 1.0, yield: 1.0,  aoe: 1, workSec: 0,   color: 0x94a3b8, kind: 'plow',   desc: 'Runed timber plow. Plow, Plant, Water & Harvest tiles with [SPACE]!' },
        { id: 'donkey_mule',    name: 'Donkey / Mule',  icon: '🫏', cost: 18000,   speed: 1.3, yield: 1.4,  aoe: 1, workSec: 5.0, color: 0x78716c, kind: 'quad',   desc: 'Sturdy mule helps tend plots & cuts Stamina drain.' },
        { id: 'oxen',           name: 'Oxen Team',      icon: '🐂', cost: 48000,   speed: 1.7, yield: 2.0,  aoe: 2, workSec: 3.8, color: 0x92400e, kind: 'quad',   desc: 'Iron-yoked oxen plow 2 plots at once through savanna clay.' },
        { id: 'draft_horse',    name: 'Draft Horse',    icon: '🐎', cost: 110000,  speed: 2.2, yield: 2.9,  aoe: 2, workSec: 2.8, color: 0xb45309, kind: 'quad',   desc: 'Elven-shod war-draft steed accelerates every cycle.' },
        { id: 'cave_troll',     name: 'Cave Troll',     icon: '🧌', cost: 260000,  speed: 3.1, yield: 4.5,  aoe: 3, workSec: 1.9, color: 0x4d7c0f, kind: 'troll',  desc: 'Hulking moss-skinned Cave Troll rips stumps & sweeps 3 plots!' },
        { id: 'mountain_troll', name: 'Mountain Troll', icon: '🏔️', cost: 620000,  speed: 4.4, yield: 6.8,  aoe: 4, workSec: 1.2, color: 0x64748b, kind: 'troll',  desc: 'Granite-shouldered Mountain Troll works 4 plots in one swing.' },
        { id: 'rock_giant',     name: 'Rock Giant',     icon: '🗿', cost: 1450000, speed: 6.4, yield: 11.2, aoe: 6, workSec: 0.75,color: 0xa8a29e, kind: 'giant',  desc: 'Living monolithic Rock Giant turns entire 6-plot villages into harvest!' },
      ],
      husbandry: [
        { id: 'h_boar',   name: 'Forest Boar Pen',         icon: '🐗', cost: 15000,  income: 450,   compostSec: 13, fertBonus: 0.16, desc: 'Tusked jungle boars root truffles & aerate soil.' },
        { id: 'h_wolf',   name: 'Dire-Wolf Kennel',        icon: '🐺', cost: 45000,  income: 1350,  compostSec: 9,  fertBonus: 0.32, desc: 'Pack guardians protect herds & speed village logistics.' },
        { id: 'h_ram',    name: 'War-Ram Fold',            icon: '🐏', cost: 125000, income: 3600,  compostSec: 6.5,fertBonus: 0.55, desc: 'Horned highland rams yield wool, meat & rich compost.' },
        { id: 'h_drake',  name: 'Cave-Drake Roost',        icon: '🐉', cost: 340000, income: 9800,  compostSec: 4.5,fertBonus: 0.85, desc: 'Warm volcanic ash from drake roosts supercharges crops.' },
        { id: 'h_behe',   name: 'Stone-Behemoth Sanctuary',icon: '🗿', cost: 880000, income: 25500, compostSec: 2.8,fertBonus: 1.35, desc: 'Ancient earth-kin bless every village with unstoppable fertility.' },
      ],
    },
  };

  function getActiveAgrarianRoute() {
    if (activeCharacterId === 'cromag') return AGRARIAN_ROUTES.cromag;
    if (activeCharacterId === 'elf' || activeCharacterId === 'troll') return AGRARIAN_ROUTES.fantasy;
    return AGRARIAN_ROUTES.tech;
  }

  const agrarianState = {
    plowTier: 0,
    herdTier: -1,
    hutLevels: {},
    cropHarvested: {},
    granary: {},
    seeds: 18,
    compost: 4,
    stamina: 100,
    maxStamina: 100,
    pop: 2,
    roles: { farmers: 1, irrigators: 0, herders: 0, elders: 1 },
    science: 0,
    techs: {},
    weatherIdx: 0,
    weatherTimer: 0,
    selectedTool: 'smart', // smart | plow | plant | water | compost
    workerTimer: 0,
    beastTimer: 0,
    compostTimer: 0,
    scienceAccum: 0,
    incomeAccum: 0,
    activeTab: 'civ',
  };
  AGRARIAN_CROP_LIST.forEach((c) => {
    agrarianState.hutLevels[c.islandId] = 1;
    agrarianState.cropHarvested[c.id] = 0;
    agrarianState.granary[c.id] = 0;
  });

  function loadAgrarianState() {
    try {
      const raw = localStorage.getItem(AGRARIAN_SAVE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (typeof d.plowTier === 'number') agrarianState.plowTier = Math.max(0, Math.min(6, d.plowTier));
      if (typeof d.herdTier === 'number') agrarianState.herdTier = Math.max(-1, Math.min(4, d.herdTier));
      if (typeof d.seeds === 'number') agrarianState.seeds = Math.max(0, d.seeds);
      if (typeof d.compost === 'number') agrarianState.compost = Math.max(0, d.compost);
      if (typeof d.pop === 'number') agrarianState.pop = Math.max(1, d.pop);
      if (typeof d.science === 'number') agrarianState.science = Math.max(0, d.science);
      if (d.roles && typeof d.roles === 'object') {
        agrarianState.roles.farmers = Math.max(0, Number(d.roles.farmers) || 0);
        agrarianState.roles.irrigators = Math.max(0, Number(d.roles.irrigators) || 0);
        agrarianState.roles.herders = Math.max(0, Number(d.roles.herders) || 0);
        agrarianState.roles.elders = Math.max(0, Number(d.roles.elders) || 0);
      }
      if (d.techs && typeof d.techs === 'object') agrarianState.techs = d.techs;
      if (d.hutLevels && typeof d.hutLevels === 'object') {
        AGRARIAN_CROP_LIST.forEach((c) => {
          const lv = Number(d.hutLevels[c.islandId]);
          if (lv >= 1 && lv <= 5) agrarianState.hutLevels[c.islandId] = lv;
        });
      }
      if (d.cropHarvested && typeof d.cropHarvested === 'object') {
        AGRARIAN_CROP_LIST.forEach((c) => { agrarianState.cropHarvested[c.id] = Math.max(0, Number(d.cropHarvested[c.id]) || 0); });
      }
      if (d.granary && typeof d.granary === 'object') {
        AGRARIAN_CROP_LIST.forEach((c) => { agrarianState.granary[c.id] = Math.max(0, Number(d.granary[c.id]) || 0); });
      }
    } catch (_) {}
  }

  function saveAgrarianState() {
    if (skipSaveOnUnload) return;
    try {
      localStorage.setItem(AGRARIAN_SAVE_KEY, JSON.stringify({
        plowTier: agrarianState.plowTier,
        herdTier: agrarianState.herdTier,
        hutLevels: agrarianState.hutLevels,
        cropHarvested: agrarianState.cropHarvested,
        granary: agrarianState.granary,
        seeds: agrarianState.seeds,
        compost: agrarianState.compost,
        pop: agrarianState.pop,
        roles: agrarianState.roles,
        science: agrarianState.science,
        techs: agrarianState.techs,
      }));
    } catch (_) {}
  }
  loadAgrarianState();

  function getAgrarianWeather() {
    return AGRARIAN_WEATHERS[agrarianState.weatherIdx % AGRARIAN_WEATHERS.length];
  }

  function getAgrarianMarketMult() {
    const w = getAgrarianWeather();
    let m = w.marketMult;
    if (w.id === 'harvest' && agrarianState.techs.calendar) m = 2.0;
    if (agrarianState.techs.granary) m *= 1.35;
    if (agrarianState.techs.rotation) m *= 1.40;
    return m;
  }

  function getAgrarianGrowthMult(islandId) {
    const route = getActiveAgrarianRoute();
    const plow = route.tiers[agrarianState.plowTier] || route.tiers[0];
    const herd = agrarianState.herdTier >= 0 ? route.husbandry[agrarianState.herdTier] : null;
    const hutLv = agrarianState.hutLevels[islandId] || 1;
    const w = getAgrarianWeather();
    return plow.speed * (1 + (herd ? herd.fertBonus : 0)) * (1 + (hutLv - 1) * 0.25) * w.growMult;
  }

  function getAgrarianPassiveIncomePerSec() {
    const unlockedAgr = AGRARIAN_CROP_LIST.filter((c) => ISLANDS[c.islandId] && ISLANDS[c.islandId].unlocked).length;
    if (unlockedAgr === 0 || agrarianState.herdTier < 0) return 0;
    const route = getActiveAgrarianRoute();
    const herd = route.husbandry[agrarianState.herdTier];
    const herderMult = 1 + (agrarianState.roles.herders || 0) * 0.35;
    return Math.round(herd.income * (1 + (unlockedAgr - 1) * 0.22) * herderMult);
  }

  function getAssignedPop() {
    const r = agrarianState.roles;
    return (r.farmers || 0) + (r.irrigators || 0) + (r.herders || 0) + (r.elders || 0);
  }

  function getTotalGranaryCrops() {
    return AGRARIAN_CROP_LIST.reduce((acc, c) => acc + (agrarianState.granary[c.id] || 0), 0);
  }

  function getPopFoodCost() {
    const base = Math.round(4 + agrarianState.pop * 2.5);
    return agrarianState.techs.granary ? Math.max(2, Math.round(base * 0.65)) : base;
  }

  function buildAgrarianBeastMesh(tier) {
    const g = new THREE.Group();
    const matMain = new THREE.MeshStandardMaterial({ color: tier.color, roughness: 0.65, metalness: tier.kind === 'tractor' || tier.kind === 'combine' ? 0.45 : 0.1 });
    const matDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
    const matAccent = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.3, roughness: 0.4 });
    const matWood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });

    if (tier.kind === 'plow') {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 0.22), matWood);
      beam.position.set(0, 0.6, 0); g.add(beam);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 4), matMain);
      blade.rotation.z = Math.PI * 0.75; blade.position.set(-0.6, 0.35, 0); g.add(blade);
      const hL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.12), matWood);
      hL.position.set(0.9, 0.85, 0.32); hL.rotation.z = 0.35; g.add(hL);
      const hR = hL.clone(); hR.position.z = -0.32; g.add(hR);
    } else if (tier.kind === 'quad') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.95, 0.95), matMain);
      body.position.set(0, 1.05, 0); body.castShadow = true; g.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.65), matMain);
      head.position.set(1.15, 1.45, 0); g.add(head);
      [[-0.65, 0.32], [-0.65, -0.32], [0.65, 0.32], [0.65, -0.32]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.85, 8), matDark);
        leg.position.set(lx, 0.42, lz); g.add(leg);
      });
      if (tier.id === 'oxen') {
        [-0.36, 0.36].forEach((hz) => {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 6), matAccent);
          horn.position.set(1.25, 1.85, hz); horn.rotation.x = hz > 0 ? 0.5 : -0.5; g.add(horn);
        });
      }
    } else if (tier.kind === 'tractor' || tier.kind === 'combine') {
      const isComb = tier.kind === 'combine';
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(isComb ? 3.2 : 2.3, 1.15, isComb ? 1.85 : 1.35), matMain);
      chassis.position.set(0, 1.05, 0); chassis.castShadow = true; g.add(chassis);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, isComb ? 1.4 : 1.1), matDark);
      cab.position.set(isComb ? 0.6 : -0.45, 2.05, 0); g.add(cab);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.1, 8), matDark);
      stack.position.set(0.75, 2.05, 0.38); g.add(stack);
      [[-0.75, 0.85, 0.55], [-0.75, -0.85, 0.55], [0.75, 0.85, 0.38], [0.75, -0.85, 0.38]].forEach(([wx, wz, wr]) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(wr, wr, 0.34, 12), matDark);
        w.rotation.x = Math.PI / 2; w.position.set(wx, wr, wz * (isComb ? 1.2 : 1)); g.add(w);
      });
      if (isComb) {
        const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.5, 10), matAccent);
        reel.rotation.x = Math.PI / 2; reel.position.set(2.0, 0.65, 0); g.add(reel);
      }
    } else if (tier.kind === 'trike') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.45, 1.45), matMain);
      body.position.set(0, 1.25, 0); body.castShadow = true; g.add(body);
      const frill = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.22, 10), matAccent);
      frill.rotation.z = Math.PI / 2; frill.position.set(1.3, 1.85, 0); g.add(frill);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.75, 0.85), matMain);
      snout.position.set(1.85, 1.45, 0); g.add(snout);
      [-0.35, 0.35].forEach((hz) => {
        const h = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.9, 6), matAccent);
        h.rotation.z = -Math.PI / 2.2; h.position.set(2.05, 1.9, hz); g.add(h);
      });
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.8, 7), matMain);
      tail.rotation.z = Math.PI / 2; tail.position.set(-2.0, 1.1, 0); g.add(tail);
    } else if (tier.kind === 'trex') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.5, 1.3), matMain);
      body.position.set(0, 1.9, 0); body.rotation.z = 0.25; body.castShadow = true; g.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.95, 0.95), matMain);
      head.position.set(1.45, 2.85, 0); g.add(head);
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.32, 0.82), matAccent);
      jaw.position.set(1.5, 2.25, 0); g.add(jaw);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.48, 2.5, 7), matMain);
      tail.rotation.z = Math.PI / 2.2; tail.position.set(-2.0, 1.55, 0); g.add(tail);
      [-0.45, 0.45].forEach((lz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.45, 0.42), matDark);
        leg.position.set(0, 0.72, lz); g.add(leg);
      });
    } else if (tier.kind === 'bronto') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(1.55, 12, 10), matMain);
      body.scale.set(1.35, 0.95, 0.95); body.position.set(0, 1.75, 0); body.castShadow = true; g.add(body);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.58, 3.6, 10), matMain);
      neck.position.set(1.75, 3.45, 0); neck.rotation.z = -0.32; g.add(neck);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), matAccent);
      head.position.set(2.45, 5.05, 0); g.add(head);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.2, 8), matMain);
      tail.rotation.z = Math.PI / 2.1; tail.position.set(-2.8, 1.45, 0); g.add(tail);
      [[-0.95, 0.65], [-0.95, -0.65], [0.95, 0.65], [0.95, -0.65]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 1.5, 8), matDark);
        leg.position.set(lx, 0.75, lz); g.add(leg);
      });
    } else {
      const isGiant = tier.kind === 'giant';
      const sc = isGiant ? 1.35 : 1.05;
      const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15 * sc, 0), matMain);
      torso.position.set(0, 1.9 * sc, 0); torso.castShadow = true; g.add(torso);
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 * sc, 0), matMain);
      head.position.set(0, 3.15 * sc, 0.25); g.add(head);
      [-0.22, 0.22].forEach((ex) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11 * sc, 6, 6), matAccent);
        eye.position.set(ex * sc, 3.2 * sc, 0.75 * sc); g.add(eye);
      });
      [-1.25, 1.25].forEach((ax) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55 * sc, 1.75 * sc, 0.55 * sc), matMain);
        arm.position.set(ax * sc, 1.65 * sc, 0.2); g.add(arm);
      });
      const club = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * sc, 0.14 * sc, 2.2 * sc, 7), matWood);
      club.position.set(1.55 * sc, 1.25 * sc, 0.85); club.rotation.x = 0.6; g.add(club);
    }
    return g;
  }

  function buildCropClusterMesh(cropDef) {
    const g = new THREE.Group();
    const matCrop = new THREE.MeshStandardMaterial({ color: cropDef.color, emissive: cropDef.color, emissiveIntensity: 0.08, roughness: 0.55 });
    const matLeaf = new THREE.MeshStandardMaterial({ color: cropDef.leaf, roughness: 0.7 });

    const offsets = [[-1.1, -0.5], [0, -0.5], [1.1, -0.5], [-1.1, 0.5], [0, 0.5], [1.1, 0.5]];
    offsets.forEach(([ox, oz]) => {
      const unit = new THREE.Group();
      unit.position.set(ox, 0, oz);
      if (cropDef.shape === 'carrot' || cropDef.shape === 'yam') {
        const root = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 7), matCrop);
        root.rotation.x = Math.PI; root.position.y = 0.25; unit.add(root);
        const top = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.65, 6), matLeaf);
        top.position.y = 0.72; unit.add(top);
      } else if (cropDef.shape === 'spud') {
        const sp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), matCrop);
        sp.scale.set(1.25, 0.8, 0.95); sp.position.y = 0.22; unit.add(sp);
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), matLeaf);
        bush.position.y = 0.62; unit.add(bush);
      } else if (cropDef.shape === 'wheat' || cropDef.shape === 'corn' || cropDef.shape === 'maize') {
        const h = cropDef.shape === 'wheat' ? 1.15 : 1.55;
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, h, 6), matLeaf);
        stalk.position.y = h * 0.5; unit.add(stalk);
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.52, 7), matCrop);
        ear.position.set(0.12, h * 0.78, 0); ear.rotation.z = -0.25; unit.add(ear);
      } else if (cropDef.shape === 'taro') {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.75, 6), matLeaf);
        stem.position.y = 0.38; unit.add(stem);
        const leaf = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.12, 0.12, 6), matCrop);
        leaf.position.y = 0.82; leaf.rotation.x = 0.28; unit.add(leaf);
      } else {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.55, 6), matLeaf);
        pole.position.y = 0.78; unit.add(pole);
        for (let k = 0; k < 3; k++) {
          const pod = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 6), matCrop);
          pod.position.set(Math.cos(k * 2.1) * 0.22, 0.45 + k * 0.38, Math.sin(k * 2.1) * 0.22);
          unit.add(pod);
        }
      }
      g.add(unit);
    });
    return { group: g, matCrop };
  }

  function buildPalmTree(isSavanna) {
    const g = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: isSavanna ? 0x6b4423 : 0x78350f, roughness: 0.9 });
    const frondMat = new THREE.MeshStandardMaterial({ color: isSavanna ? 0x65a30d : 0x16a34a, roughness: 0.72 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 4.4, 7), trunkMat);
    trunk.position.y = 2.2; trunk.rotation.z = 0.1; trunk.castShadow = true; g.add(trunk);
    const frondCount = isSavanna ? 5 : 7;
    for (let i = 0; i < frondCount; i++) {
      const ang = (i / frondCount) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.BoxGeometry(isSavanna ? 2.4 : 2.1, 0.12, 0.72), frondMat);
      frond.position.set(Math.cos(ang) * 1.15, 4.35, Math.sin(ang) * 1.15);
      frond.rotation.y = -ang;
      frond.rotation.z = isSavanna ? -0.06 : -0.32;
      g.add(frond);
    }
    return g;
  }

  function buildThatchedHut() {
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.88 });
    const thatchMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.92 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.75, roughness: 0.35 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 });

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.1, 0.45, 10), stoneMat);
    plinth.position.y = 0.22; plinth.visible = false; g.add(plinth);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.45, 2.4, 10), wallMat);
    wall.position.y = 1.25; wall.castShadow = true; g.add(wall);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.25, 2.5, 10), thatchMat);
    roof.position.y = 3.55; roof.castShadow = true; g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.45, 0.35), doorMat);
    door.position.set(0, 0.85, 2.25); g.add(door);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), doorMat);
    lantern.position.set(0, 4.95, 0); lantern.visible = false; g.add(lantern);

    return { group: g, plinth, lantern };
  }

  var agrarianReady = false;
  const agrarianVillages = [];

  function syncPlotVisuals(plot) {
    // 5-stage visual state: fallow | tilled | growing | ripe
    plot.weedGroup.visible = (plot.stage === 'fallow');
    plot.cluster.visible = (plot.stage === 'growing' || plot.stage === 'ripe');
    plot.readyRing.visible = (plot.stage === 'ripe');
    plot.waterRing.visible = (plot.stage === 'growing' && !plot.watered);
    plot.fertGlow.visible = !!plot.fertilized;

    if (plot.stage === 'fallow') {
      plot.bedMat.color.setHex(0x4b5320); // wild grassy earth
    } else if (plot.watered) {
      plot.bedMat.color.setHex(0x231208); // rich dark wet loam
    } else {
      plot.bedMat.color.setHex(0x6b4423); // dry furrowed dirt
    }

    if (plot.stage === 'growing') {
      plot.cluster.scale.set(1, 0.16 + plot.prog * 0.84, 1);
      plot.matCrop.emissiveIntensity = 0.08;
    } else if (plot.stage === 'ripe') {
      plot.cluster.scale.set(1, 1.08, 1);
    }
  }

  function buildAgrarianEraWorld() {
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 });
    const fernMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 });

    AGRARIAN_CROP_LIST.forEach((cropDef, idx) => {
      const isl = ISLANDS[cropDef.islandId];
      if (!isl || !isl.group) return;
      const g = isl.group;
      const isSav = isl.biome === 'savanna';

      [[-15.5, -13.5], [15.5, -13.5], [-15.5, 13.5], [15.5, 13.5]].forEach(([px, pz], ci) => {
        const palm = buildPalmTree(isSav);
        palm.position.set(px, 0, pz);
        palm.rotation.y = ci * 1.4 + idx * 0.7;
        palm.scale.setScalar(0.88 + (ci % 2) * 0.18);
        g.add(palm);

        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), rockMat);
        rock.position.set(px + (px < 0 ? 2.4 : -2.4), 0.55, pz + (pz < 0 ? 1.2 : -1.2));
        rock.scale.set(1.2, 0.75, 1.0);
        g.add(rock);

        const fern = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.75, 6), fernMat);
        fern.position.set(px + (px < 0 ? 1.2 : -1.2), 0.38, pz + (pz < 0 ? 2.4 : -2.4));
        g.add(fern);
      });

      const hut = buildThatchedHut();
      hut.group.position.set(10.5, 0, -9.5);
      g.add(hut.group);
      const hutLv = agrarianState.hutLevels[isl.id] || 1;
      hut.group.scale.setScalar(1 + (hutLv - 1) * 0.1);
      hut.plinth.visible = hutLv >= 2;
      hut.lantern.visible = hutLv >= 3;

      const hutLbl = createWorldLabel(
        new THREE.Vector3(isl.cx + 10.5, 5.4, isl.cz - 9.5),
        `🛖 ${cropDef.machine} (Lv.${hutLv})`,
        'Stand near Hut to Rest (+Stamina) · 🌾 Agrarian',
        'machine'
      );

      const penX = 10.5, penZ = 8.5;
      const penGroup = new THREE.Group();
      penGroup.position.set(penX, 0, penZ);
      [
        [8.4, 0.22, 0.22, 0, 0.85, -3.6], [8.4, 0.22, 0.22, 0, 0.85, 3.6],
        [0.22, 0.22, 7.4, -4.1, 0.85, 0], [0.22, 0.22, 7.4, 4.1, 0.85, 0],
      ].forEach(([w, h, d, fx, fy, fz]) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), borderMat);
        rail.position.set(fx, fy, fz); penGroup.add(rail);
      });
      const beastHolder = new THREE.Group();
      penGroup.add(beastHolder);
      g.add(penGroup);

      const penLbl = createWorldLabel(
        new THREE.Vector3(isl.cx + penX, 4.2, isl.cz + penZ),
        '🚜 PLOW & BEAST PEN',
        'Scales with your Hero Class!',
        'portal'
      );

      const plots = [];
      const plotCoords = [
        [-9.5, -7.5], [-2.5, -7.5],
        [-9.5,  0.0], [-2.5,  0.0],
        [-9.5,  7.5], [-2.5,  7.5],
      ];
      plotCoords.forEach(([ox, oz], pi) => {
        const plotG = new THREE.Group();
        plotG.position.set(ox, 0, oz);

        const bedMat = new THREE.MeshStandardMaterial({ color: 0x4b5320, roughness: 0.95 });
        const bed = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.28, 3.0), bedMat);
        bed.position.y = 0.14; bed.receiveShadow = true; plotG.add(bed);

        const rim = new THREE.Mesh(new THREE.BoxGeometry(4.85, 0.18, 3.25), borderMat);
        rim.position.y = 0.09; plotG.add(rim);

        // Wild savanna/jungle grass tufts shown when FALLOW
        const weedGroup = new THREE.Group();
        [[-1.2, -0.5], [0.2, 0.4], [1.3, -0.3], [-0.5, 0.6]].forEach(([wx, wz]) => {
          const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.65, 5), fernMat);
          tuft.position.set(wx, 0.55, wz); weedGroup.add(tuft);
        });
        plotG.add(weedGroup);

        const cluster = buildCropClusterMesh(cropDef);
        cluster.group.position.y = 0.28;
        plotG.add(cluster.group);

        const readyRing = new THREE.Mesh(
          new THREE.RingGeometry(1.75, 2.05, 24),
          new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
        );
        readyRing.rotation.x = -Math.PI / 2; readyRing.position.y = 0.32;
        plotG.add(readyRing);

        // Blue ring when planted & DRY (needs watering!)
        const waterRing = new THREE.Mesh(
          new THREE.RingGeometry(1.55, 1.75, 20),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
        );
        waterRing.rotation.x = -Math.PI / 2; waterRing.position.y = 0.31;
        plotG.add(waterRing);

        // Golden corner sparkle when FERTILIZED
        const fertGlow = new THREE.Mesh(
          new THREE.BoxGeometry(4.4, 0.06, 2.8),
          new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.22 })
        );
        fertGlow.position.y = 0.29;
        plotG.add(fertGlow);

        g.add(plotG);
        // Start with 2 plots already growing (1 dry, 1 watered), 2 tilled, 2 fallow so player sees all mechanics right away!
        const initStage = pi < 2 ? 'growing' : (pi < 4 ? 'tilled' : 'fallow');
        const plotObj = {
          worldX: isl.cx + ox,
          worldZ: isl.cz + oz,
          stage: initStage,
          prog: pi === 0 ? 0.55 : (pi === 1 ? 0.25 : 0),
          watered: pi === 0,
          waterTimer: pi === 0 ? 12 : 0,
          fertilized: false,
          bedMat,
          weedGroup,
          cluster: cluster.group,
          matCrop: cluster.matCrop,
          readyRing,
          waterRing,
          fertGlow,
        };
        syncPlotVisuals(plotObj);
        plots.push(plotObj);
      });

      if (cropDef.islandId < 18) {
        const nextId = cropDef.islandId + 1;
        const nextIsl = ISLANDS[nextId];
        let bx = isl.cx - 16.5, bz = isl.cz, arrow = '←';
        if (cropDef.islandId === 14) { bx = isl.cx; bz = isl.cz - 14.5; arrow = '↑'; }
        else if (cropDef.islandId >= 15) { bx = isl.cx + 16.5; bz = isl.cz; arrow = '→'; }
        const bridgeCost = Math.round(28000 * Math.pow(1.65, idx));
        addPad({
          id: `agrBridge${cropDef.islandId}to${nextId}`,
          islandId: cropDef.islandId,
          title: `${arrow} BRIDGE TO ${nextIsl.badge} (${nextIsl.name})`,
          x: bx, z: bz, radius: 1.85, cost: bridgeCost, visible: true,
          isBridge: true, requiresMastery: cropDef.islandId, ringColor: nextIsl.rimHex,
          onUnlock: () => {
            openBridgeAndIsland(BRIDGE_BY_ISLAND[nextId], nextId);
            spawnFloatText(new THREE.Vector3(bx, 3.2, bz), `🌾 ${nextIsl.badge} ${nextIsl.name} UNLOCKED!`, '#4ade80');
            updateHUD(); updateGoal();
            if (typeof renderAgrarianModal === 'function') renderAgrarianModal();
          },
        });
      }

      agrarianVillages.push({
        islandId: isl.id,
        cropDef,
        hut,
        hutX: isl.cx + 10.5,
        hutZ: isl.cz - 9.5,
        hutLbl,
        penGroup,
        beastHolder,
        penLbl,
        plots,
        bobPhase: idx * 0.9,
      });
    });

    agrarianReady = true;
    refreshAgrarianClassVisuals();
  }

  function refreshAgrarianClassVisuals() {
    if (!agrarianReady) return;
    const route = getActiveAgrarianRoute();
    const tier = route.tiers[agrarianState.plowTier] || route.tiers[0];
    const herd = agrarianState.herdTier >= 0 ? route.husbandry[agrarianState.herdTier] : null;
    agrarianVillages.forEach((v) => {
      while (v.beastHolder.children.length > 0) v.beastHolder.remove(v.beastHolder.children[0]);
      v.beastHolder.add(buildAgrarianBeastMesh(tier));
      if (v.penLbl && v.penLbl.tNode && v.penLbl.sNode) {
        v.penLbl.tNode.textContent = `${tier.icon} ${tier.name.toUpperCase()} (AoE ${tier.aoe})`;
        v.penLbl.sNode.textContent = herd ? `${herd.icon} ${herd.name} (+$${herd.income.toLocaleString()}/s)` : `${route.badge} · Upgrade in 🌾 Agrarian`;
      }
      const hutLv = agrarianState.hutLevels[v.islandId] || 1;
      v.hut.group.scale.setScalar(1 + (hutLv - 1) * 0.1);
      v.hut.plinth.visible = hutLv >= 2;
      v.hut.lantern.visible = hutLv >= 3;
      if (v.hutLbl && v.hutLbl.tNode && v.hutLbl.sNode) {
        v.hutLbl.tNode.textContent = `🛖 ${v.cropDef.machine} (Lv.${hutLv})`;
        v.hutLbl.sNode.textContent = `Rest near Hut (+Stamina) · ${v.cropDef.icon} ${v.cropDef.name}`;
      }
    });
    if (agrBackdrop && agrBackdrop.classList.contains('open')) renderAgrarianModal();
  }

  function completeHarvestOnPlot(village, plot, isManual) {
    const isl = ISLANDS[village.islandId];
    const crop = village.cropDef;
    const route = getActiveAgrarianRoute();
    const tier = route.tiers[agrarianState.plowTier] || route.tiers[0];
    const hutLv = agrarianState.hutLevels[village.islandId] || 1;
    const fertMult = plot.fertilized ? 1.6 : 1.0;

    plot.stage = 'tilled'; // soil stays tilled, ready to replant!
    plot.prog = 0;
    plot.fertilized = false;
    syncPlotVisuals(plot);

    const qtyYield = Math.max(1, Math.round(tier.yield * (1 + (hutLv - 1) * 0.35) * fertMult * (isManual ? 1.25 : 1.0)));
    const seedGain = agrarianState.techs.rotation ? 3 : 2;
    agrarianState.granary[crop.id] = (agrarianState.granary[crop.id] || 0) + qtyYield;
    agrarianState.cropHarvested[crop.id] = (agrarianState.cropHarvested[crop.id] || 0) + qtyYield;
    agrarianState.seeds += seedGain;
    agrarianState.science += 1;

    // Advance island harvest contract
    if (isl && !isl.mastered && isl.contracts && isl.contracts[isl.contractIdx]) {
      const c = isl.contracts[isl.contractIdx];
      isl.contractProg += qtyYield;
      if (isl.contractProg >= c.qty) {
        state.cash += c.pay;
        state.totalEarned += c.pay;
        isl.contractIdx += 1;
        isl.contractProg = 0;
        if (isl.contractIdx >= isl.contracts.length) {
          isl.mastered = true;
          sfxBridgeOpen();
          spawnFloatText(new THREE.Vector3(isl.cx, 4.0, isl.cz), `🏆 ${isl.badge} ${isl.name} MASTERED! +$${c.pay.toLocaleString()}`, '#fde047');
        }
      }
    }

    if (isManual) {
      sfxUnlock();
      spawnFloatText(new THREE.Vector3(plot.worldX, 2.7, plot.worldZ), `${crop.icon} +${qtyYield} to Granary · +${seedGain}🌱 · +1🧪`, '#4ade80');
    } else if (state.curIslandId === village.islandId) {
      spawnFloatText(new THREE.Vector3(plot.worldX, 2.2, plot.worldZ), `🧑‍🌾 ${crop.icon} +${qtyYield} Harvested`, '#fde047');
    }
    updateHUD();
    updateGoal();
    saveAgrarianState();
  }

  function applyFarmActionToPlot(village, plot, action, isManual) {
    if (action === 'plow' && plot.stage === 'fallow') {
      plot.stage = 'tilled';
      plot.watered = getAgrarianWeather().autoWater;
      plot.waterTimer = plot.watered ? 18 : 0;
      syncPlotVisuals(plot);
      if (isManual) spawnFloatText(new THREE.Vector3(plot.worldX, 2.3, plot.worldZ), '🪓 PLOWED!', '#fbbf24');
      return true;
    }
    if (action === 'plant' && plot.stage === 'tilled') {
      if (agrarianState.seeds <= 0) {
        if (isManual) spawnFloatText(new THREE.Vector3(plot.worldX, 2.4, plot.worldZ), '❌ Out of Seeds! Buy in 🌾 Agrarian', '#f87171');
        return false;
      }
      agrarianState.seeds -= 1;
      plot.stage = 'growing';
      plot.prog = 0.02;
      if (getAgrarianWeather().autoWater) { plot.watered = true; plot.waterTimer = 18; }
      syncPlotVisuals(plot);
      if (isManual) spawnFloatText(new THREE.Vector3(plot.worldX, 2.3, plot.worldZ), `🌱 PLANTED ${village.cropDef.icon}!`, '#4ade80');
      return true;
    }
    if (action === 'water' && (plot.stage === 'growing' || plot.stage === 'tilled') && !plot.watered) {
      plot.watered = true;
      plot.waterTimer = 18;
      syncPlotVisuals(plot);
      if (isManual) spawnFloatText(new THREE.Vector3(plot.worldX, 2.3, plot.worldZ), '💧 WATERED!', '#38bdf8');
      return true;
    }
    if (action === 'compost' && (plot.stage === 'tilled' || plot.stage === 'growing') && !plot.fertilized) {
      if (agrarianState.compost <= 0) {
        if (isManual) spawnFloatText(new THREE.Vector3(plot.worldX, 2.4, plot.worldZ), '❌ No Compost! Build Husbandry Pen', '#f87171');
        return false;
      }
      agrarianState.compost -= 1;
      plot.fertilized = true;
      syncPlotVisuals(plot);
      if (isManual) spawnFloatText(new THREE.Vector3(plot.worldX, 2.3, plot.worldZ), '💩 RICH SOIL (+60% Yield)!', '#fde047');
      return true;
    }
    if (action === 'harvest' && plot.stage === 'ripe') {
      completeHarvestOnPlot(village, plot, isManual);
      return true;
    }
    return false;
  }

  function smartActionForPlot(plot) {
    if (plot.stage === 'ripe') return 'harvest';
    if (plot.stage === 'fallow') return 'plow';
    if (plot.stage === 'tilled') return 'plant';
    if (plot.stage === 'growing' && !plot.watered) return 'water';
    if (plot.stage === 'growing' && !plot.fertilized && agrarianState.compost > 0) return 'compost';
    return null;
  }

  function getNearestAgrarianContext() {
    const v = agrarianVillages.find((x) => x.islandId === state.curIslandId);
    if (!v) return null;
    const dHut = Math.hypot(player.pos.x - v.hutX, player.pos.z - v.hutZ);
    let bestPlot = null, bestDist = 4.6;
    v.plots.forEach((p) => {
      const d = Math.hypot(player.pos.x - p.worldX, player.pos.z - p.worldZ);
      if (d < bestDist) { bestDist = d; bestPlot = p; }
    });
    return { village: v, plot: bestPlot, nearHut: dHut < 5.5 };
  }

  function triggerPlayerFarmAction() {
    const ctx = getNearestAgrarianContext();
    if (!ctx) return;

    if (ctx.nearHut && !ctx.plot) {
      agrarianState.stamina = agrarianState.maxStamina;
      sfxUnlock();
      spawnFloatText(new THREE.Vector3(player.pos.x, 3.0, player.pos.z), '🛖 RESTED AT HUT! ⚡ Stamina Full', '#38bdf8');
      return;
    }
    if (!ctx.plot) {
      spawnFloatText(new THREE.Vector3(player.pos.x, 2.5, player.pos.z), 'Walk onto a crop plot to farm!', '#fde047');
      return;
    }

    const action = agrarianState.selectedTool === 'smart'
      ? smartActionForPlot(ctx.plot)
      : (ctx.plot.stage === 'ripe' ? 'harvest' : agrarianState.selectedTool);

    if (!action) {
      spawnFloatText(new THREE.Vector3(ctx.plot.worldX, 2.3, ctx.plot.worldZ), `⏳ Growing ${Math.round(ctx.plot.prog * 100)}% (Watered)`, '#86efac');
      return;
    }

    const staminaCost = Math.max(2, 6 - agrarianState.plowTier);
    if (action !== 'harvest' && agrarianState.stamina < staminaCost) {
      spawnFloatText(new THREE.Vector3(player.pos.x, 2.8, player.pos.z), '😮‍💨 Low Stamina! Stand near Hut or Eat Crop!', '#f87171');
      return;
    }

    const route = getActiveAgrarianRoute();
    const tier = route.tiers[agrarianState.plowTier] || route.tiers[0];
    const maxTargets = Math.min(6, tier.aoe + (agrarianState.techs.terracing ? 2 : 0));

    // Sort village plots by distance to player for AoE sweeps!
    const sorted = ctx.village.plots
      .map((p) => ({ p, d: Math.hypot(p.worldX - ctx.plot.worldX, p.worldZ - ctx.plot.worldZ) }))
      .sort((a, b) => a.d - b.d);

    let hits = 0;
    for (let i = 0; i < sorted.length && hits < maxTargets; i++) {
      const targetPlot = sorted[i].p;
      const act = (i === 0) ? action : (agrarianState.selectedTool === 'smart' ? smartActionForPlot(targetPlot) : action);
      if (act && applyFarmActionToPlot(ctx.village, targetPlot, act, true)) {
        hits++;
      }
    }
    if (hits > 0) {
      if (action !== 'harvest') agrarianState.stamina = Math.max(0, agrarianState.stamina - staminaCost);
      sfxScrap(player.pos);
      saveAgrarianState();
    }
  }

  function runVillagerAndBeastWork(workCount) {
    let left = workCount;
    for (let vi = 0; vi < agrarianVillages.length && left > 0; vi++) {
      const v = agrarianVillages[vi];
      const isl = ISLANDS[v.islandId];
      if (!isl || !isl.unlocked) continue;
      for (let pi = 0; pi < v.plots.length && left > 0; pi++) {
        const p = v.plots[pi];
        const act = smartActionForPlot(p);
        if (act && act !== 'compost') {
          if (applyFarmActionToPlot(v, p, act, false)) left--;
        }
      }
    }
  }

  // DOM refs for in-world Farming HUD
  const agrFarmHud = document.getElementById('agr-farm-hud');
  const agrHudWeather = document.getElementById('agr-hud-weather');
  const agrHudStamina = document.getElementById('agr-hud-stamina');
  const agrHudSeeds = document.getElementById('agr-hud-seeds');
  const agrHudCompost = document.getElementById('agr-hud-compost');
  const agrHudPop = document.getElementById('agr-hud-pop');
  const agrTilePrompt = document.getElementById('agr-tile-prompt');
  const btnAgrAction = document.getElementById('btn-agr-action');
  const agrToolBtns = {
    smart: document.getElementById('agr-tool-smart'),
    plow: document.getElementById('agr-tool-plow'),
    plant: document.getElementById('agr-tool-plant'),
    water: document.getElementById('agr-tool-water'),
    compost: document.getElementById('agr-tool-compost'),
  };

  function setAgrarianTool(toolId) {
    agrarianState.selectedTool = toolId;
    Object.keys(agrToolBtns).forEach((k) => {
      if (agrToolBtns[k]) agrToolBtns[k].classList.toggle('active', k === toolId);
    });
  }
  Object.keys(agrToolBtns).forEach((k) => {
    if (agrToolBtns[k]) agrToolBtns[k].addEventListener('click', () => setAgrarianTool(k));
  });
  if (btnAgrAction) btnAgrAction.addEventListener('click', triggerPlayerFarmAction);

  window.addEventListener('keydown', (e) => {
    const cur = ISLANDS[state.curIslandId];
    if (!cur || !cur.isAgrarian) return;
    if (document.querySelector('.modal-overlay.open')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      triggerPlayerFarmAction();
    } else if (e.key === '1') setAgrarianTool('smart');
    else if (e.key === '2') setAgrarianTool('plow');
    else if (e.key === '3') setAgrarianTool('plant');
    else if (e.key === '4') setAgrarianTool('water');
    else if (e.key === '5') setAgrarianTool('compost');
  });

  function updateAgrarianEra(dt) {
    if (!agrarianReady || agrarianVillages.length === 0) return;
    const route = getActiveAgrarianRoute();
    const tier = route.tiers[agrarianState.plowTier] || route.tiers[0];
    const herd = agrarianState.herdTier >= 0 ? route.husbandry[agrarianState.herdTier] : null;
    const wheelMult = agrarianState.techs.wheel ? 2.0 : 1.0;

    // 1. Dynamic Tropical Weather Cycle
    const curWeather = getAgrarianWeather();
    const wDur = (curWeather.id === 'monsoon' && agrarianState.techs.calendar) ? curWeather.dur * 1.45 : curWeather.dur;
    agrarianState.weatherTimer += dt;
    if (agrarianState.weatherTimer >= wDur) {
      agrarianState.weatherTimer = 0;
      agrarianState.weatherIdx = (agrarianState.weatherIdx + 1) % AGRARIAN_WEATHERS.length;
      const nw = getAgrarianWeather();
      if (ISLANDS[state.curIslandId] && ISLANDS[state.curIslandId].isAgrarian) {
        spawnFloatText(new THREE.Vector3(player.pos.x, 3.5, player.pos.z), `WEATHER SHIFT: ${nw.label}!`, '#38bdf8');
      }
    }

    // 2. Passive Husbandry Income, Compost Production & Elder Science Generation
    const incPerSec = getAgrarianPassiveIncomePerSec();
    if (incPerSec > 0) {
      agrarianState.incomeAccum += incPerSec * dt;
      if (agrarianState.incomeAccum >= 1) {
        const whole = Math.floor(agrarianState.incomeAccum);
        agrarianState.incomeAccum -= whole;
        state.cash += whole;
        state.totalEarned += whole;
      }
    }
    if (herd) {
      agrarianState.compostTimer += dt * (1 + (agrarianState.roles.herders || 0) * 0.45);
      if (agrarianState.compostTimer >= herd.compostSec) {
        agrarianState.compostTimer = 0;
        agrarianState.compost = Math.min(99, agrarianState.compost + 1);
      }
    }
    const elders = agrarianState.roles.elders || 0;
    if (elders > 0) {
      agrarianState.scienceAccum += dt * elders * 0.22 * wheelMult;
      if (agrarianState.scienceAccum >= 1) {
        const sWhole = Math.floor(agrarianState.scienceAccum);
        agrarianState.scienceAccum -= sWhole;
        agrarianState.science += sWhole;
      }
    }

    // 3. Villager Workforce (Farmers + Irrigators) & Plow/Beast Auto-Work
    const farmers = agrarianState.roles.farmers || 0;
    if (farmers > 0) {
      agrarianState.workerTimer += dt * wheelMult;
      const interval = Math.max(1.1, 4.5 / farmers);
      if (agrarianState.workerTimer >= interval) {
        agrarianState.workerTimer = 0;
        runVillagerAndBeastWork(1);
      }
    }
    if (tier.workSec > 0) {
      agrarianState.beastTimer += dt * wheelMult;
      if (agrarianState.beastTimer >= tier.workSec) {
        agrarianState.beastTimer = 0;
        runVillagerAndBeastWork(Math.max(1, Math.floor(tier.aoe / 2)));
      }
    }

    // 4. Update all 3D Plots across unlocked Agrarian villages
    const irrigators = agrarianState.roles.irrigators || 0;
    const autoWaterAll = curWeather.autoWater || agrarianState.techs.irrigation || irrigators >= 2;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.007);

    agrarianVillages.forEach((v) => {
      const isl = ISLANDS[v.islandId];
      if (!isl || !isl.unlocked) return;

      v.bobPhase += dt * (1.8 + agrarianState.plowTier * 0.25);
      v.beastHolder.position.y = Math.abs(Math.sin(v.bobPhase)) * 0.22;
      v.beastHolder.rotation.y = Math.sin(v.bobPhase * 0.5) * 0.55;

      const baseSpeed = getAgrarianGrowthMult(v.islandId);
      v.plots.forEach((plot) => {
        if (autoWaterAll && (plot.stage === 'growing' || plot.stage === 'tilled') && !plot.watered) {
          plot.watered = true;
          plot.waterTimer = 18;
          syncPlotVisuals(plot);
        }
        if (plot.stage === 'growing') {
          if (plot.watered && !curWeather.autoWater) {
            plot.waterTimer -= dt;
            if (plot.waterTimer <= 0) {
              plot.watered = false;
              syncPlotVisuals(plot);
            }
          }
          const moistureMult = plot.watered ? 1.0 : 0.25;
          const fertSpeed = plot.fertilized ? 1.35 : 1.0;
          plot.prog = Math.min(1, plot.prog + (dt / v.cropDef.growSec) * baseSpeed * moistureMult * fertSpeed);
          plot.cluster.scale.set(1, 0.16 + plot.prog * 0.84, 1);
          if (plot.prog >= 1) {
            plot.stage = 'ripe';
            syncPlotVisuals(plot);
          }
        } else if (plot.stage === 'ripe') {
          plot.matCrop.emissiveIntensity = 0.35 + pulse * 0.55;
          plot.readyRing.scale.setScalar(0.95 + pulse * 0.1);
        }
      });
    });

    // 5. Update In-World Farming HUD Bar + Hut Hearth Stamina Regen
    const curIsl = ISLANDS[state.curIslandId];
    const onAgrarian = !!(curIsl && curIsl.isAgrarian);
    if (agrFarmHud) agrFarmHud.hidden = !onAgrarian;
    if (onAgrarian) {
      const ctx = getNearestAgrarianContext();
      if (ctx && ctx.nearHut) {
        agrarianState.stamina = Math.min(agrarianState.maxStamina, agrarianState.stamina + dt * 24);
      } else {
        agrarianState.stamina = Math.min(agrarianState.maxStamina, agrarianState.stamina + dt * 2.5);
      }
      if (agrHudWeather) agrHudWeather.textContent = curWeather.label;
      if (agrHudStamina) agrHudStamina.textContent = `⚡ Stamina ${Math.round(agrarianState.stamina)}/${agrarianState.maxStamina}`;
      if (agrHudSeeds) agrHudSeeds.textContent = `🌱 Seeds: ${agrarianState.seeds}`;
      if (agrHudCompost) agrHudCompost.textContent = `💩 Compost: ${agrarianState.compost}`;
      if (agrHudPop) agrHudPop.textContent = `👥 Pop: ${agrarianState.pop} · 🧪 ${Math.floor(agrarianState.science)}`;

      if (ctx && ctx.plot) {
        const p = ctx.plot;
        const c = ctx.village.cropDef;
        if (p.stage === 'fallow') {
          if (btnAgrAction) btnAgrAction.textContent = '🪓 PLOW PLOT [SPACE]';
          if (agrTilePrompt) agrTilePrompt.textContent = 'Wild Earth · Press [SPACE] to till soil into a farm bed';
        } else if (p.stage === 'tilled') {
          if (btnAgrAction) btnAgrAction.textContent = `🌱 PLANT ${c.name.toUpperCase()} [SPACE]`;
          if (agrTilePrompt) agrTilePrompt.textContent = `Tilled Soil · Press [SPACE] to sow ${c.icon} ${c.name} (1 Seed)`;
        } else if (p.stage === 'growing' && !p.watered) {
          if (btnAgrAction) btnAgrAction.textContent = '💧 WATER SOIL [SPACE]';
          if (agrTilePrompt) agrTilePrompt.textContent = `DRY (${Math.round(p.prog * 100)}%) · Growing slowly! Press [SPACE] to Water`;
        } else if (p.stage === 'growing') {
          if (btnAgrAction) btnAgrAction.textContent = agrarianState.compost > 0 && !p.fertilized ? '💩 FERTILIZE [SPACE]' : `⏳ GROWING ${Math.round(p.prog * 100)}%`;
          if (agrTilePrompt) agrTilePrompt.textContent = `Watered ${c.icon} (${Math.round(p.prog * 100)}%)` + (p.fertilized ? ' · ✨ Fertilized (+60% Yield)' : '');
        } else if (p.stage === 'ripe') {
          if (btnAgrAction) btnAgrAction.textContent = `🌾 HARVEST ${c.name.toUpperCase()} [SPACE]`;
          if (agrTilePrompt) agrTilePrompt.textContent = `RIPE ${c.icon} ${c.name}! Press [SPACE] to harvest into your Granary`;
        }
      } else if (ctx && ctx.nearHut) {
        if (btnAgrAction) btnAgrAction.textContent = '🛖 REST AT HUT [SPACE]';
        if (agrTilePrompt) agrTilePrompt.textContent = 'Warm Hearth · Resting restores Stamina rapidly!';
      } else {
        if (btnAgrAction) btnAgrAction.textContent = '🚜 FARM ACTION [SPACE]';
        if (agrTilePrompt) agrTilePrompt.textContent = 'Step onto any plot to Plow → Plant → Water → Harvest · Keys [1-5] switch tools';
      }
    }
  }

  // Modal UI Wiring (5 Tabs: Civ & Granary, Tech Tree, Plow/Beast Route, Husbandry, 8 Villages)
  const btnAgrarian = document.getElementById('btn-agrarian');
  const agrBackdrop = document.getElementById('agrarian-backdrop');
  const btnCloseAgrarian = document.getElementById('btn-close-agrarian');
  const btnAgrSwitchHero = document.getElementById('btn-agr-switch-hero');
  const agrTabMap = {
    civ:      { btn: document.getElementById('tab-agr-civ'),      body: document.getElementById('agr-civ-body') },
    tech:     { btn: document.getElementById('tab-agr-tech'),     body: document.getElementById('agr-tech-body') },
    plow:     { btn: document.getElementById('tab-agr-plow'),     body: document.getElementById('agr-plow-body') },
    herd:     { btn: document.getElementById('tab-agr-herd'),     body: document.getElementById('agr-herd-body') },
    villages: { btn: document.getElementById('tab-agr-villages'), body: document.getElementById('agr-villages-body') },
  };

  function setAgrarianTab(tab) {
    agrarianState.activeTab = tab;
    Object.keys(agrTabMap).forEach((k) => {
      if (agrTabMap[k].body) agrTabMap[k].body.hidden = (k !== tab);
      if (agrTabMap[k].btn) agrTabMap[k].btn.classList.toggle('accent', k === tab);
    });
    renderAgrarianModal();
  }
  Object.keys(agrTabMap).forEach((k) => {
    if (agrTabMap[k].btn) agrTabMap[k].btn.addEventListener('click', () => setAgrarianTab(k));
  });

  function renderAgrarianModal() {
    if (!agrBackdrop) return;
    const route = getActiveAgrarianRoute();
    const curPlow = route.tiers[agrarianState.plowTier] || route.tiers[0];
    const w = getAgrarianWeather();
    const mMult = getAgrarianMarketMult();

    const badgeEl = document.getElementById('agr-route-badge');
    const hintEl = document.getElementById('agr-route-hint');
    const statPop = document.getElementById('agr-stat-pop');
    const statPlow = document.getElementById('agr-stat-plow');
    const statWeather = document.getElementById('agr-stat-weather');
    const statInc = document.getElementById('agr-stat-income');

    if (badgeEl) badgeEl.textContent = route.badge;
    if (hintEl) hintEl.textContent = route.hint;
    if (statPop) statPop.textContent = `👥 ${agrarianState.pop} Pop · 🧪 ${Math.floor(agrarianState.science)} Sci`;
    if (statPlow) statPlow.textContent = `${curPlow.icon} ${curPlow.name} (AoE ${curPlow.aoe})`;
    if (statWeather) statWeather.textContent = `${w.label} (${mMult.toFixed(2)}×)`;
    if (statInc) statInc.textContent = `$${getAgrarianPassiveIncomePerSec().toLocaleString()}/s · 💩 ${agrarianState.compost}`;

    // Tab 1: Civ & Granary
    const rolesEl = document.getElementById('agr-roles-list');
    const idlePop = Math.max(0, agrarianState.pop - getAssignedPop());
    const popDesc = document.getElementById('agr-pop-desc');
    if (popDesc) popDesc.textContent = `Idle Villagers: ${idlePop} / ${agrarianState.pop} · Assign workers to automate farming, irrigation, herding & science!`;
    if (rolesEl) {
      rolesEl.replaceChildren();
      [
        { key: 'farmers',    label: '🧑‍🌾 Farmers',    desc: 'Till, plant & harvest plots' },
        { key: 'irrigators', label: '💧 Irrigators', desc: '2+ keeps all plots watered' },
        { key: 'herders',    label: '🦕 Herders',    desc: '+35% Husbandry & Compost' },
        { key: 'elders',     label: '🔬 Elders',     desc: 'Generate 🧪 Science' },
      ].forEach((role) => {
        const row = document.createElement('div'); row.className = 'agr-role-row';
        const info = document.createElement('div');
        const strong = document.createElement('strong'); strong.textContent = `${role.label}: ${agrarianState.roles[role.key] || 0}`;
        const small = document.createElement('div'); small.className = 'agr-tier-desc'; small.textContent = role.desc;
        info.append(strong, small);

        const ctrls = document.createElement('div'); ctrls.className = 'agr-role-ctrls';
        const btnMin = document.createElement('button'); btnMin.type = 'button'; btnMin.className = 'agr-mini-btn'; btnMin.textContent = '−';
        btnMin.disabled = (agrarianState.roles[role.key] || 0) <= 0;
        btnMin.addEventListener('click', () => {
          agrarianState.roles[role.key] = Math.max(0, (agrarianState.roles[role.key] || 0) - 1);
          saveAgrarianState(); renderAgrarianModal();
        });
        const btnPlus = document.createElement('button'); btnPlus.type = 'button'; btnPlus.className = 'agr-mini-btn'; btnPlus.textContent = '+';
        btnPlus.disabled = idlePop <= 0;
        btnPlus.addEventListener('click', () => {
          if (agrarianState.pop - getAssignedPop() <= 0) return;
          agrarianState.roles[role.key] = (agrarianState.roles[role.key] || 0) + 1;
          saveAgrarianState(); renderAgrarianModal();
        });
        ctrls.append(btnMin, btnPlus);
        row.append(info, ctrls);
        rolesEl.appendChild(row);
      });
    }

    const btnFeed = document.getElementById('btn-agr-feed-pop');
    const foodCost = getPopFoodCost();
    const totalFood = getTotalGranaryCrops();
    if (btnFeed) {
      btnFeed.textContent = `🍲 Feed (${foodCost} Crops) → +1 Pop`;
      btnFeed.disabled = totalFood < foodCost;
    }

    const granEl = document.getElementById('agr-granary-list');
    let totalSellVal = 0;
    if (granEl) {
      granEl.replaceChildren();
      AGRARIAN_CROP_LIST.forEach((c) => {
        const qty = agrarianState.granary[c.id] || 0;
        const unitPrice = Math.round(c.baseVal * mMult);
        totalSellVal += qty * unitPrice;
        if (qty <= 0 && !(ISLANDS[c.islandId] && ISLANDS[c.islandId].unlocked)) return;
        const row = document.createElement('div'); row.className = 'agr-granary-row';
        const left = document.createElement('span');
        left.textContent = `${c.icon} ${c.name}: ${qty} ($${unitPrice.toLocaleString()} ea)`;
        const btnSell = document.createElement('button'); btnSell.type = 'button'; btnSell.className = 'agr-mini-btn';
        btnSell.textContent = qty > 0 ? `Sell $${(qty * unitPrice).toLocaleString()}` : 'Empty';
        btnSell.disabled = qty <= 0;
        btnSell.addEventListener('click', () => {
          const curQty = agrarianState.granary[c.id] || 0;
          if (curQty <= 0) return;
          const earn = curQty * Math.round(c.baseVal * getAgrarianMarketMult());
          agrarianState.granary[c.id] = 0;
          state.cash += earn; state.totalEarned += earn;
          sfxUnlock(); saveAgrarianState(); updateHUD(); renderAgrarianModal();
        });
        row.append(left, btnSell);
        granEl.appendChild(row);
      });
    }
    const btnSellAll = document.getElementById('btn-agr-sell-all');
    if (btnSellAll) {
      btnSellAll.textContent = `💰 Sell All ($${totalSellVal.toLocaleString()})`;
      btnSellAll.disabled = totalSellVal <= 0;
    }
    const btnEat = document.getElementById('btn-agr-eat-crop');
    if (btnEat) btnEat.disabled = totalFood <= 0;

    // Tab 2: Civilization Tech Tree
    const techGrid = document.getElementById('agr-tech-grid');
    if (techGrid) {
      techGrid.replaceChildren();
      AGRARIAN_TECHS.forEach((t) => {
        const owned = !!agrarianState.techs[t.id];
        const card = document.createElement('div');
        card.className = 'agr-tier-card' + (owned ? ' is-owned' : (agrarianState.science >= t.sciCost ? ' is-next' : ''));
        const head = document.createElement('div'); head.className = 'agr-tier-head';
        const title = document.createElement('span'); title.className = 'agr-tier-title'; title.textContent = `${t.icon} ${t.name}`;
        const badge = document.createElement('span'); badge.className = 'agr-tier-badge'; badge.textContent = owned ? '✓ RESEARCHED' : `🧪 ${t.sciCost} Sci`;
        head.append(title, badge);
        const desc = document.createElement('div'); desc.className = 'agr-tier-desc'; desc.textContent = t.desc;
        card.append(head, desc);
        if (!owned) {
          const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'hud-btn accent';
          btn.textContent = `🔬 Research (🧪 ${t.sciCost})`;
          btn.disabled = agrarianState.science < t.sciCost;
          btn.addEventListener('click', () => {
            if (agrarianState.science < t.sciCost) return;
            agrarianState.science -= t.sciCost;
            agrarianState.techs[t.id] = true;
            sfxBridgeOpen();
            saveAgrarianState();
            renderAgrarianModal();
          });
          card.appendChild(btn);
        }
        techGrid.appendChild(card);
      });
    }

    // Tab 3: Plow / Beast Route
    const plowGrid = document.getElementById('agr-plow-grid');
    if (plowGrid) {
      plowGrid.replaceChildren();
      route.tiers.forEach((t, idx) => {
        const owned = idx <= agrarianState.plowTier;
        const isNext = idx === agrarianState.plowTier + 1;
        const card = document.createElement('div');
        card.className = 'agr-tier-card' + (owned ? ' is-owned' : '') + (isNext ? ' is-next' : '');
        const head = document.createElement('div'); head.className = 'agr-tier-head';
        const title = document.createElement('span'); title.className = 'agr-tier-title'; title.textContent = `${t.icon} ${t.name}`;
        const badge = document.createElement('span'); badge.className = 'agr-tier-badge'; badge.textContent = owned ? '✓ OWNED' : `Tier ${idx + 1}`;
        head.append(title, badge);
        const desc = document.createElement('div'); desc.className = 'agr-tier-desc'; desc.textContent = t.desc;
        const stats = document.createElement('div'); stats.className = 'agr-tier-stats';
        stats.textContent = `AoE ${t.aoe} Plots · Grow ×${t.speed.toFixed(1)} · Yield ×${t.yield.toFixed(1)}`;
        card.append(head, desc, stats);
        if (isNext) {
          const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'hud-btn accent';
          btn.textContent = `⬆️ Upgrade ($${t.cost.toLocaleString()})`;
          btn.disabled = state.cash < t.cost;
          btn.addEventListener('click', () => {
            if (state.cash < t.cost) return;
            state.cash -= t.cost; agrarianState.plowTier = idx;
            sfxBridgeOpen(); saveAgrarianState(); refreshAgrarianClassVisuals(); updateHUD(); renderAgrarianModal();
          });
          card.appendChild(btn);
        }
        plowGrid.appendChild(card);
      });
    }

    // Tab 4: Animal Husbandry
    const herdGrid = document.getElementById('agr-herd-grid');
    if (herdGrid) {
      herdGrid.replaceChildren();
      route.husbandry.forEach((h, idx) => {
        const owned = idx <= agrarianState.herdTier;
        const isNext = idx === agrarianState.herdTier + 1;
        const card = document.createElement('div');
        card.className = 'agr-tier-card' + (owned ? ' is-owned' : '') + (isNext ? ' is-next' : '');
        const head = document.createElement('div'); head.className = 'agr-tier-head';
        const title = document.createElement('span'); title.className = 'agr-tier-title'; title.textContent = `${h.icon} ${h.name}`;
        const badge = document.createElement('span'); badge.className = 'agr-tier-badge'; badge.textContent = owned ? '✓ ACTIVE' : `Pen ${idx + 1}`;
        head.append(title, badge);
        const desc = document.createElement('div'); desc.className = 'agr-tier-desc'; desc.textContent = h.desc;
        const stats = document.createElement('div'); stats.className = 'agr-tier-stats';
        stats.textContent = `+$${h.income.toLocaleString()}/s · 💩 1/${h.compostSec}s · +${Math.round(h.fertBonus * 100)}% Grow`;
        card.append(head, desc, stats);
        if (isNext) {
          const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'hud-btn accent';
          btn.textContent = `🏡 Build Pen ($${h.cost.toLocaleString()})`;
          btn.disabled = state.cash < h.cost;
          btn.addEventListener('click', () => {
            if (state.cash < h.cost) return;
            state.cash -= h.cost; agrarianState.herdTier = idx;
            sfxBridgeOpen(); saveAgrarianState(); refreshAgrarianClassVisuals(); updateHUD(); renderAgrarianModal();
          });
          card.appendChild(btn);
        }
        herdGrid.appendChild(card);
      });
    }

    // Tab 5: 8 Villages & Huts
    const vGrid = document.getElementById('agr-village-grid');
    if (vGrid) {
      vGrid.replaceChildren();
      AGRARIAN_CROP_LIST.forEach((c) => {
        const isl = ISLANDS[c.islandId];
        const vObj = agrarianVillages.find((x) => x.islandId === c.islandId);
        const unlocked = !!(isl && isl.unlocked);
        const hutLv = agrarianState.hutLevels[c.islandId] || 1;
        const upgCost = Math.round(c.baseVal * 8 * Math.pow(2.1, hutLv - 1));
        const ripeCount = vObj ? vObj.plots.filter((p) => p.stage === 'ripe').length : 0;
        const dryCount = vObj ? vObj.plots.filter((p) => p.stage === 'growing' && !p.watered).length : 0;

        const card = document.createElement('div');
        card.className = 'agr-village-card ' + (unlocked ? 'is-unlocked' : 'is-locked');
        const head = document.createElement('div'); head.className = 'agr-tier-head';
        const title = document.createElement('span'); title.className = 'agr-tier-title'; title.textContent = `${c.icon} LVL ${c.lvl} · ${c.name}`;
        const badge = document.createElement('span'); badge.className = 'agr-tier-badge';
        badge.textContent = unlocked ? (isl.mastered ? '★ MASTERED' : `${ripeCount} Ripe · ${dryCount} Dry`) : '🔒 LOCKED';
        head.append(title, badge);
        const desc = document.createElement('div'); desc.className = 'agr-tier-desc';
        desc.textContent = `🛖 ${c.machine} (Lv.${hutLv}/5) · Stored: ${agrarianState.granary[c.id] || 0}`;
        const acts = document.createElement('div'); acts.className = 'agr-village-acts';
        if (unlocked) {
          const btnJump = document.createElement('button'); btnJump.type = 'button'; btnJump.className = 'hud-btn'; btnJump.textContent = '🧭 Jump';
          btnJump.addEventListener('click', () => {
            if (mech.active) ejectActiveVehicle();
            player.pos.set(isl.cx, 0, isl.cz + 3); player.char.root.position.copy(player.pos);
            state.curIslandId = isl.id; agrBackdrop.classList.remove('open'); updateHUD(); updateGoal();
          });
          acts.appendChild(btnJump);
          const btnUpg = document.createElement('button'); btnUpg.type = 'button'; btnUpg.className = 'hud-btn accent';
          if (hutLv >= 5) { btnUpg.textContent = '✓ Hut Max'; btnUpg.disabled = true; }
          else {
            btnUpg.textContent = `🛖 Lv.${hutLv + 1} ($${upgCost.toLocaleString()})`;
            btnUpg.disabled = state.cash < upgCost;
            btnUpg.addEventListener('click', () => {
              if (state.cash < upgCost) return;
              state.cash -= upgCost; agrarianState.hutLevels[c.islandId] = hutLv + 1;
              sfxBridgeOpen(); saveAgrarianState(); refreshAgrarianClassVisuals(); updateHUD(); renderAgrarianModal();
            });
          }
          acts.appendChild(btnUpg);
        }
        card.append(head, desc, acts);
        vGrid.appendChild(card);
      });
    }
  }

  // Civ & Granary Action Buttons
  const btnBuySeeds = document.getElementById('btn-agr-buy-seeds');
  if (btnBuySeeds) {
    btnBuySeeds.addEventListener('click', () => {
      if (state.cash < 2500) return;
      state.cash -= 2500; agrarianState.seeds += 10;
      sfxUnlock(); saveAgrarianState(); updateHUD(); renderAgrarianModal();
    });
  }
  const btnFeedPop = document.getElementById('btn-agr-feed-pop');
  if (btnFeedPop) {
    btnFeedPop.addEventListener('click', () => {
      let need = getPopFoodCost();
      if (getTotalGranaryCrops() < need) return;
      for (const c of AGRARIAN_CROP_LIST) {
        const take = Math.min(need, agrarianState.granary[c.id] || 0);
        agrarianState.granary[c.id] = (agrarianState.granary[c.id] || 0) - take;
        need -= take;
        if (need <= 0) break;
      }
      agrarianState.pop += 1;
      sfxBridgeOpen(); saveAgrarianState(); renderAgrarianModal();
    });
  }
  const btnEatCrop = document.getElementById('btn-agr-eat-crop');
  if (btnEatCrop) {
    btnEatCrop.addEventListener('click', () => {
      for (const c of AGRARIAN_CROP_LIST) {
        if ((agrarianState.granary[c.id] || 0) > 0) {
          agrarianState.granary[c.id] -= 1;
          agrarianState.stamina = Math.min(agrarianState.maxStamina, agrarianState.stamina + 45);
          sfxUnlock(); saveAgrarianState(); renderAgrarianModal();
          break;
        }
      }
    });
  }
  const btnSellAll = document.getElementById('btn-agr-sell-all');
  if (btnSellAll) {
    btnSellAll.addEventListener('click', () => {
      const mMult = getAgrarianMarketMult();
      let earned = 0;
      AGRARIAN_CROP_LIST.forEach((c) => {
        const q = agrarianState.granary[c.id] || 0;
        if (q > 0) { earned += q * Math.round(c.baseVal * mMult); agrarianState.granary[c.id] = 0; }
      });
      if (earned > 0) {
        state.cash += earned; state.totalEarned += earned;
        sfxBridgeOpen(); saveAgrarianState(); updateHUD(); renderAgrarianModal();
      }
    });
  }

  if (btnAgrarian && agrBackdrop) {
    btnAgrarian.addEventListener('click', () => { agrBackdrop.classList.add('open'); renderAgrarianModal(); });
  }
  if (btnCloseAgrarian && agrBackdrop) {
    btnCloseAgrarian.addEventListener('click', () => agrBackdrop.classList.remove('open'));
  }
  if (agrBackdrop) {
    agrBackdrop.addEventListener('click', (e) => { if (e.target === agrBackdrop) agrBackdrop.classList.remove('open'); });
  }
  if (btnAgrSwitchHero && agrBackdrop) {
    btnAgrSwitchHero.addEventListener('click', () => {
      agrBackdrop.classList.remove('open');
      const cp = document.getElementById('btn-char-pick');
      if (cp) cp.click();
    });
  }

  buildAgrarianEraWorld();

    window._bitFactoryReady = true;
})();
