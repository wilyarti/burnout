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

  function playTone(freq, dur, type = 'sine', vol = 0.11, slideTo = null) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function sfxPickup(n) { const b = 360 + Math.min(n, 18) * 30; playTone(b, 0.08, 'triangle', 0.1, b * 1.24); }
  function sfxDrop() { playTone(300, 0.075, 'sine', 0.09, 210); }
  function sfxCoin(c = 1) { const f = 820 + Math.min(c, 8) * 70; playTone(f, 0.07, 'sine', 0.085, f * 1.38); }
  function sfxScrap() { playTone(165, 0.14, 'sawtooth', 0.07, 115); }
  function sfxLaunch() { playTone(210, 0.16, 'triangle', 0.11, 680); }
  function sfxMuxClick() { playTone(660, 0.06, 'square', 0.08, 920); }
  function sfxGateOk() {
    playTone(523.25, 0.085, 'triangle', 0.11);
    setTimeout(() => playTone(659.25, 0.1, 'triangle', 0.11), 50);
    setTimeout(() => playTone(783.99, 0.13, 'triangle', 0.12), 100);
  }
  function sfxGateZero() { playTone(220, 0.1, 'sawtooth', 0.055, 175); }
  function sfxUnlock() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => playTone(f, 0.18, 'triangle', 0.13), i * 60));
  }
  function sfxContractDone() {
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => setTimeout(() => playTone(f, 0.18, 'triangle', 0.13), i * 55));
  }
  function sfxBridgeOpen() {
    [392, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((f, i) => setTimeout(() => playTone(f, 0.22, 'triangle', 0.14), i * 65));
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
  function sfxSimdBlast() {
    [261.6, 329.6, 392.0, 523.25, 659.25, 1046.5].forEach((f, i) => setTimeout(() => playTone(f, 0.22, 'triangle', 0.13), i * 38));
  }

  /* =========================================================================
     BINARY NUMBER & LOGIC CHIP TIERS
     ========================================================================= */
  const BIT_DEF = {
    '0':     { label: '0',    sub: '0₂',     color: 0x38bdf8, text: '#e0f2fe', value: 4,    emissive: 0x0369a1, num: 0 },
    '1':     { label: '1',    sub: '1₂',     color: 0xf59e0b, text: '#fef3c7', value: 5,    emissive: 0xb45309, num: 1 },
    'not1':  { label: '1*',   sub: '!0',     color: 0x10b981, text: '#d1fae5', value: 22,   emissive: 0x047857, num: 1 },
    'not0':  { label: '0*',   sub: '!1',     color: 0x2dd4bf, text: '#ccfbf1', value: 24,   emissive: 0x0f766e, num: 0 },
    'and1':  { label: '1&',   sub: '1&1',    color: 0xfacc15, text: '#fef9c3', value: 52,   emissive: 0xa16207, num: 1 },
    'and0':  { label: '0&',   sub: '0',      color: 0x64748b, text: '#e2e8f0', value: 2,    emissive: 0x334155, num: 0 },
    'xor1':  { label: '1^',   sub: '1^0',    color: 0xc084fc, text: '#f3e8ff', value: 78,   emissive: 0x7e22ce, num: 1 },
    'xor0':  { label: '0^',   sub: '0',      color: 0x64748b, text: '#e2e8f0', value: 2,    emissive: 0x334155, num: 0 },
    'num2':  { label: '2',    sub: '10₂',    color: 0xf97316, text: '#ffedd5', value: 85,   emissive: 0xc2410c, num: 2 },
    'num4':  { label: '4',    sub: '100₂',   color: 0xec4899, text: '#fce7f3', value: 155,  emissive: 0xbe185d, num: 4 },
    'num8':  { label: '8',    sub: '1000₂',  color: 0x8b5cf6, text: '#ede9fe', value: 290,  emissive: 0x6d28d9, num: 8 },
    'num16': { label: '16',   sub: '10000₂', color: 0x06b6d4, text: '#cffafe', value: 520,  emissive: 0x0e7490, num: 16 },
    'num32': { label: '32',   sub: '2⁵',     color: 0x22c55e, text: '#dcfce7', value: 650,  emissive: 0x15803d, num: 32 },
    'num64': { label: '64',   sub: '2⁶',     color: 0xef4444, text: '#fee2e2', value: 980,  emissive: 0xb91c1c, num: 64 },
    'mux0':  { label: 'M0',   sub: 'SEL=0',  color: 0x38bdf8, text: '#082f49', value: 1150, emissive: 0x0284c7, num: 128 },
    'mux1':  { label: 'M1',   sub: 'SEL=1',  color: 0xf472b6, text: '#500724', value: 1450, emissive: 0xdb2777, num: 128 },
    'byte':  { label: '255',  sub: '0xFF',   color: 0xfde047, text: '#422006', value: 2100, emissive: 0xeab308, num: 255 },
    'kb':    { label: '1KB',  sub: '1024',   color: 0x38bdf8, text: '#082f49', value: 4200, emissive: 0x0284c7, num: 1024 },
    'vec4':  { label: 'VEC4', sub: 'SIMD×4', color: 0xf43f5e, text: '#fef9c3', value: 6200, emissive: 0xbe123c, num: 4096 },
  };

  function bitVal(kind) { return BIT_DEF[kind].num & 1; }
  function isShiftable(kind) {
    return kind === 'num2' || kind === 'num4' || kind === 'num8' || kind === 'num16' || kind === 'num32';
  }
  function isMuxInput(kind) {
    return kind === 'num4' || kind === 'num8' || kind === 'num16' || kind === 'num32' || kind === 'num64';
  }
  function isSimdInput(kind) {
    return BIT_DEF[kind].num >= 16;
  }

  /* =========================================================================
     4 PROGRESSIVELY LARGER ISLANDS + MASTERY CONTRACT LADDERS
     ========================================================================= */
  const ISLANDS = [
    {
      id: 0, badge: 'LVL 1', name: 'BIT SHED', cx: 0, cz: 0, w: 22, d: 20, mult: 1.0,
      floorHex: '#25354c', gridHex: 'rgba(148, 163, 184, 0.16)', rimHex: 0x38bdf8,
      desc: 'Master NOT (!A), AND (1&1=1), and XOR (1^0=1) contracts to unlock Bridge 1.',
      unlocked: true, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['0', '1'], qty: 6, pay: 5, title: 'STARTER: Ship 0s or 1s', hint: 'Ship 6 raw bits to fund NOT Gate ($25)', short: '0 or 1' },
        { accept: ['not1'], qty: 3, pay: 24, title: 'NOT GATE: Make 1* (!0)', hint: 'Feed 0 (blue) into NOT Gate → flips 0 to 1*!', short: '1* (!0)' },
        { accept: ['not0'], qty: 2, pay: 28, title: 'NOT GATE: Make 0* (!1)', hint: 'Feed 1 (gold) into NOT Gate → flips 1 to 0*!', short: '0* (!1)' },
        { accept: ['and1'], qty: 3, pay: 58, title: 'AND GATE: Make 1& (1 & 1)', hint: 'AND only outputs 1 when BOTH A and B are 1!', short: '1& (1&1)' },
        { accept: ['xor1'], qty: 3, pay: 85, title: 'XOR GATE: Make 1^ (1 ^ 0)', hint: 'XOR outputs 1 ONLY when inputs are DIFFERENT (1 and 0)!', short: '1^ (1^0)' },
      ],
      postAccept: ['not1', 'not0', 'and1', 'xor1'],
    },
    {
      id: 1, badge: 'LVL 2', name: 'BINARY MILL', cx: 30, cz: 0, w: 26, d: 24, mult: 1.35,
      floorHex: '#352740', gridHex: 'rgba(251, 146, 60, 0.16)', rimHex: 0xf97316,
      desc: 'Build binary powers of 2 (1+1=2, then << 1 to 4 → 8 → 16) to unlock Bridge 2.',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['num2'], qty: 4, pay: 90, title: 'BINARY ADD: Make 2 (10₂)', hint: 'Feed 1 + 1 into Binary Adder → 2 (10₂)!', short: '2 (10₂)' },
        { accept: ['num4'], qty: 4, pay: 165, title: 'LEFT SHIFT: Make 4 (2 << 1)', hint: 'Feed 2 into Barrel Shifter: << 1 doubles 2 → 4!', short: '4 (100₂)' },
        { accept: ['num8'], qty: 4, pay: 300, title: 'DOUBLE AGAIN: Make 8 (4 << 1)', hint: 'Loop 4 back into Shifter: 4 << 1 = 8 (1000₂)!', short: '8 (1000₂)' },
        { accept: ['num16'], qty: 3, pay: 520, title: 'POWER OF 2: Make 16 (8 << 1)', hint: 'Shift 8 << 1 = 16 (10000₂) to master Binary Mill!', short: '16 (2⁴)' },
      ],
      postAccept: ['num2', 'num4', 'num8', 'num16', 'num32', 'num64'],
    },
    {
      id: 2, badge: 'LVL 3', name: 'BYTE MEGACORP', cx: 30, cz: -31, w: 30, d: 26, mult: 1.85,
      floorHex: '#19353a', gridHex: 'rgba(56, 189, 248, 0.18)', rimHex: 0x22d3ee,
      desc: 'Master feedback shift loops and 2:1 Multiplexer SEL=0/SEL=1 routing to unlock Bridge 3.',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['num32', 'num64'], qty: 4, pay: 460, title: 'TURBO SHIFT: Make 32 or 64', hint: 'Shift 4/8s up to 32 (2⁵) or 64 (2⁶) to fund 2:1 MUX!', short: '32 or 64' },
        { accept: ['mux0'], qty: 3, pay: 1150, title: 'MUX SEL=0: Route Lane D0', hint: 'Keep MUX at SEL=0 & load D0 to output M0!', short: 'M0 (SEL=0)' },
        { accept: ['mux1'], qty: 3, pay: 1500, title: 'MUX SEL=1: Flip Switch → D1', hint: 'Step on green SEL pad to flip SEL=1, then load D1 → M1!', short: 'M1 (SEL=1)' },
        { accept: ['byte'], qty: 3, pay: 2300, title: 'FULL BYTE: Ship 255 (0xFF)', hint: 'Feed 64 into MUX (either lane) to pack a 0xFF Byte!', short: '255 (0xFF)' },
      ],
      postAccept: ['num32', 'num64', 'mux0', 'mux1', 'byte'],
    },
    {
      id: 3, badge: 'LVL 4', name: 'SIMD MECH FOUNDRY', cx: -8, cz: -31, w: 34, d: 30, mult: 2.5,
      floorHex: '#2d1d46', gridHex: 'rgba(250, 204, 21, 0.18)', rimHex: 0xfacc15,
      desc: 'Pilot the MK-IV SIMD Mech Suit to feed 4 parallel lanes at once into the SIMD Multiplexer!',
      unlocked: false, mastered: false, contractIdx: 0, contractProg: 0,
      contracts: [
        { accept: ['num16', 'num32'], qty: 8, pay: 650, title: 'FOUNDRY PREP: Fund MK-IV Mech', hint: 'Ship 16/32 blocks to build the MK-IV Mech Suit ($6,500)!', short: '16 or 32' },
        { accept: ['vec4'], qty: 4, pay: 6200, title: 'SIMD ×4: Fire 4 Lanes in 1 Cycle', hint: 'Climb into MK-IV Mech & slam 4 blocks into SIMD MUX → VEC4!', short: 'VEC4 (SIMD)' },
        { accept: ['kb'], qty: 3, pay: 4600, title: 'KILOBYTE: Forge 1KB (1024)', hint: 'Combine two 32/Byte blocks in 1KB Server Forge!', short: '1KB (1024)' },
      ],
      postAccept: ['vec4', 'kb', 'byte'],
    },
  ];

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
  scene.fog = new THREE.Fog(0x0f1a2b, 62, 130);

  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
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

  scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x1e293b, 0.88));
  const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.95);
  dirLight.position.set(22, 38, 18);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  const sd = 34;
  dirLight.shadow.camera.left = -sd;
  dirLight.shadow.camera.right = sd;
  dirLight.shadow.camera.top = sd;
  dirLight.shadow.camera.bottom = -sd;
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 110;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);
  scene.add(dirLight.target);

  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: 0x0b1628, roughness: 0.45, metalness: 0.25 })
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(10, -1.65, -16);
  scene.add(waterMesh);

  /* =========================================================================
     PROCEDURAL TEXTURES & SHARED GEOMETRY
     ========================================================================= */
  const bitTextureCache = {};
  function getBitMaterials(kind) {
    if (bitTextureCache[kind]) return bitTextureCache[kind];
    const def = BIT_DEF[kind];
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#' + def.color.toString(16).padStart(6, '0');
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,255,255,0.52)';
    g.lineWidth = 10;
    g.strokeRect(8, 8, 112, 112);
    g.fillStyle = def.text;
    const fontSize = def.label.length >= 4 ? 36 : def.label.length === 3 ? 44 : def.label.length === 2 ? 54 : 64;
    g.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(def.label, 64, 54);
    g.fillStyle = (kind === 'byte' || kind === 'kb' || kind === 'mux0') ? 'rgba(15,23,42,0.84)' : 'rgba(255,255,255,0.88)';
    g.font = '800 19px ui-monospace, monospace';
    g.fillText(def.sub, 64, 102);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const isRare = kind === 'byte' || kind === 'kb' || kind === 'vec4' || kind === 'mux0' || kind === 'mux1';
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: isRare ? 0.16 : 0.34,
      metalness: isRare ? 0.45 : 0.1,
      emissive: new THREE.Color(def.emissive),
      emissiveIntensity: isRare ? 0.36 : 0.18,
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

  const bitGeo = new THREE.BoxGeometry(0.66, 0.46, 0.66);
  const vecGeo = new THREE.BoxGeometry(0.92, 0.62, 0.92);
  const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.22, metalness: 0.55 });
  function createBitMesh(kind) {
    const m = new THREE.Mesh(kind === 'vec4' ? vecGeo : bitGeo, getBitMaterials(kind));
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /* =========================================================================
     BUILD THE 4 PROGRESSIVELY LARGER ISLANDS + 3 BUILDABLE BRIDGES
     ========================================================================= */
  const walkRects = [];
  function addWalkRect(minX, maxX, minZ, maxZ) {
    walkRects.push({ minX, maxX, minZ, maxZ });
  }
  function isPointWalkable(x, z) {
    for (const r of walkRects) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return true;
    }
    return false;
  }

  ISLANDS.forEach((isl) => {
    const g = new THREE.Group();
    g.position.set(isl.cx, 0, isl.cz);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(isl.w, 1.4, isl.d),
      new THREE.MeshStandardMaterial({ map: makeFloorTexture(isl.floorHex, isl.gridHex, Math.round(isl.w * 0.65), Math.round(isl.d * 0.65)), roughness: 0.85 })
    );
    deck.position.y = -0.7;
    deck.receiveShadow = true;
    g.add(deck);

    const trimMat = new THREE.MeshStandardMaterial({ color: isl.rimHex, emissive: isl.rimHex, emissiveIntensity: 0.25, roughness: 0.45 });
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

    scene.add(g);
    isl.group = g;
    if (isl.unlocked) {
      addWalkRect(isl.cx - isl.w / 2 + 0.7, isl.cx + isl.w / 2 - 0.7, isl.cz - isl.d / 2 + 0.7, isl.cz + isl.d / 2 - 0.7);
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

  const bridge1to2 = createBridgeObject({ x1: 11, z1: 0, x2: 17, z2: 0, colorHex: 0xf97316 });
  const bridge2to3 = createBridgeObject({ x1: 30, z1: -12, x2: 30, z2: -18, colorHex: 0x22d3ee });
  const bridge3to4 = createBridgeObject({ x1: 15, z1: -31, x2: 9, z2: -31, colorHex: 0xfacc15 });

  function openBridgeAndIsland(bridgeObj, islandId) {
    bridgeObj.open = true;
    bridgeObj.opening = true;
    bridgeObj.elapsed = 0;
    addWalkRect(bridgeObj.walkRect.minX, bridgeObj.walkRect.maxX, bridgeObj.walkRect.minZ, bridgeObj.walkRect.maxZ);

    const isl = ISLANDS[islandId];
    if (!isl.unlocked) {
      isl.unlocked = true;
      addWalkRect(isl.cx - isl.w / 2 + 0.7, isl.cx + isl.w / 2 - 0.7, isl.cz - isl.d / 2 + 0.7, isl.cz + isl.d / 2 - 0.7);
    }
    state.maxUnlockedIsland = Math.max(state.maxUnlockedIsland, islandId);
    sfxBridgeOpen();
  }

  /* =========================================================================
     ARTICULATED ROBOT & HULKBUSTER SIMD MECH SUIT BUILDERS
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
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.5, 0.12, 16),
        new THREE.MeshStandardMaterial({ color: antennaColor, roughness: 0.3 })
      );
      brim.position.set(0, 0.34, 0.04);
      headGroup.add(brim);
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

    return { root, torsoGroup, headGroup, eyeL, eyeR, antOrb, armL, armR, legL, legR, blinkTimer: 1.5 + Math.random() * 2.5 };
  }

  function createMegaSuit() {
    const root = new THREE.Group();
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.24, metalness: 0.45 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.62 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 });
    const arcMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.3 });

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.45, 24),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.42 })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    root.add(shadowDisc);

    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 1.68;
    root.add(torsoGroup);

    const torsoCore = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.55, 1.35), redMat);
    torsoCore.castShadow = true;
    torsoGroup.add(torsoCore);

    const cockpitGlow = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.95, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x38bdf8, emissiveIntensity: 0.85 })
    );
    cockpitGlow.position.set(0, 0.05, 0.55);
    torsoGroup.add(cockpitGlow);

    const hatchPivot = new THREE.Group();
    hatchPivot.position.set(0, -0.52, 0.7);
    const chestArmor = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.05, 0.26), goldMat);
    chestArmor.position.set(0, 0.52, 0.08);
    chestArmor.castShadow = true;
    const arcReactor = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 18), arcMat);
    arcReactor.rotation.x = Math.PI / 2;
    arcReactor.position.set(0, 0.58, 0.22);
    hatchPivot.add(chestArmor, arcReactor);
    torsoGroup.add(hatchPivot);

    const backRack = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.24, 1.35), darkMat);
    backRack.position.set(0, -0.32, -1.25);
    backRack.castShadow = true;
    const backFrame = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.35, 0.25), goldMat);
    backFrame.position.set(0, 0.25, -0.78);
    torsoGroup.add(backRack, backFrame);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.96, 0.06);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 14), redMat);
    dome.scale.set(1.15, 0.82, 1.08);
    dome.castShadow = true;
    const faceplate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.44, 0.3), goldMat);
    faceplate.position.set(0, -0.02, 0.46);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.08), arcMat);
    eyeL.position.set(-0.2, 0.05, 0.62);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.2;
    headGroup.add(dome, faceplate, eyeL, eyeR);
    torsoGroup.add(headGroup);

    const armL = new THREE.Group(); armL.position.set(-1.26, 0.38, 0);
    const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.56, 14, 12), redMat);
    pauldronL.scale.set(1.0, 0.9, 1.15); pauldronL.castShadow = true;
    const bicepL = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.05, 12), goldMat);
    bicepL.position.y = -0.62; bicepL.castShadow = true;
    const fistL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 0.56), redMat);
    fistL.position.y = -1.24; fistL.castShadow = true;
    armL.add(pauldronL, bicepL, fistL);

    const armR = new THREE.Group(); armR.position.set(1.26, 0.38, 0);
    const pauldronR = pauldronL.clone();
    const bicepR = bicepL.clone();
    const fistR = fistL.clone();
    armR.add(pauldronR, bicepR, fistR);
    torsoGroup.add(armL, armR);

    const legL = new THREE.Group(); legL.position.set(-0.52, 0.92, 0);
    const thighL = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.85, 0.56), redMat);
    thighL.position.y = -0.38; thighL.castShadow = true;
    const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.84), goldMat);
    bootL.position.set(0, -0.76, 0.12); bootL.castShadow = true;
    legL.add(thighL, bootL);

    const legR = new THREE.Group(); legR.position.set(0.52, 0.92, 0);
    const thighR = thighL.clone();
    const bootR = bootL.clone();
    legR.add(thighR, bootR);

    root.add(legL, legR);
    root.visible = false;
    scene.add(root);

    return { root, torsoGroup, headGroup, hatchPivot, eyeL, eyeR, armL, armR, legL, legR, blinkTimer: 3.0 };
  }

  function animateRobot(char, isMoving, walkCycle, dt, baseY = 0.78, isHeavy = false) {
    char.blinkTimer -= dt;
    if (char.blinkTimer <= 0) char.blinkTimer = 2.4 + Math.random() * 2.6;
    const blinking = !isHeavy && char.blinkTimer < 0.11;
    char.eyeL.scale.y = blinking ? 0.18 : 1;
    char.eyeR.scale.y = blinking ? 0.18 : 1;

    if (isMoving) {
      const s = Math.sin(walkCycle);
      const stride = isHeavy ? 0.52 : 0.78;
      char.legL.rotation.x = s * stride;
      char.legR.rotation.x = -s * stride;
      char.armL.rotation.x = -s * (isHeavy ? 0.42 : 0.65);
      char.armR.rotation.x = s * (isHeavy ? 0.42 : 0.65);
      char.torsoGroup.position.y = baseY + Math.abs(s) * (isHeavy ? 0.16 : 0.11);
      char.torsoGroup.rotation.x = isHeavy ? 0.08 : 0.12;
      char.torsoGroup.rotation.z = s * (isHeavy ? 0.08 : 0.06);
    } else {
      char.legL.rotation.x *= 0.8;
      char.legR.rotation.x *= 0.8;
      char.armL.rotation.x *= 0.8;
      char.armR.rotation.x *= 0.8;
      char.torsoGroup.position.y += (baseY + Math.sin(performance.now() * 0.004) * 0.035 - char.torsoGroup.position.y) * 0.18;
      char.torsoGroup.rotation.x *= 0.85;
      char.torsoGroup.rotation.z *= 0.85;
    }
  }

  /* =========================================================================
     HELPERS: PADS, LABELS, CUSTOM 3D MACHINE MODELS, FLYING ITEMS
     ========================================================================= */
  const floatLayer = document.getElementById('float-layer');
  const worldLabels = [];
  const floatingTexts = [];
  const flyItems = [];
  const tmpVec = new THREE.Vector3();

  function projectToScreen(worldPos) {
    tmpVec.copy(worldPos).project(camera);
    return {
      x: (tmpVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-tmpVec.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  function spawnFloatText(worldPos, text, color = '#fde047') {
    const el = document.createElement('div');
    el.className = 'float-pop';
    el.textContent = text;
    el.style.color = color;
    floatLayer.appendChild(el);
    floatingTexts.push({ el, pos: worldPos.clone(), t: 0, dur: 1.35 });
  }

  function createWorldLabel(pos, title, sub, kindClass = '') {
    const el = document.createElement('div');
    el.className = 'pad-label' + (kindClass ? ' ' + kindClass : '');
    const tNode = document.createElement('span'); tNode.textContent = title;
    const sNode = document.createElement('span'); sNode.className = 'sub'; sNode.textContent = sub;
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

  function createFloorPad(x, z, radius, colorHex, ringHex) {
    const g = new THREE.Group();
    g.position.set(x, 0.02, z);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.06, 28),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.7, transparent: true, opacity: 0.48 })
    );
    base.receiveShadow = true;
    g.add(base);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.14, radius, 32),
      new THREE.MeshBasicMaterial({ color: ringHex, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    g.add(ring);
    scene.add(g);
    return { group: g, base, ring };
  }

  function createProgressRing(x, z, radius, colorHex = 0xfacc15) {
    const g = new THREE.Group();
    g.position.set(x, 0.07, z);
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
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 })
    );
    pedestal.position.y = 0.22; pedestal.castShadow = true; pedestal.receiveShadow = true;
    g.add(pedestal);
    const emitter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.76, 1.0, 16),
      new THREE.MeshStandardMaterial({ color: def.color, emissive: def.emissive, emissiveIntensity: 0.28, roughness: 0.28 })
    );
    emitter.position.set(-0.5, 0.84, -0.5); emitter.castShadow = true;
    g.add(emitter);
    scene.add(g);
    return g;
  }

  function createGateMachineModel(x, z, mainColor, accentColor, isDual) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(isDual ? 3.1 : 2.2, 1.32, 2.1),
      new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.34 })
    );
    chassis.position.y = 0.66; chassis.castShadow = true; chassis.receiveShadow = true;
    g.add(chassis);
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(isDual ? 2.4 : 1.65, 0.34, 1.5),
      new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.34, roughness: 0.25 })
    );
    cap.position.y = 1.46; cap.castShadow = true;
    g.add(cap);
    const piston = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.68, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 })
    );
    piston.position.y = 1.82; piston.castShadow = true;
    g.add(piston);
    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, piston, popTime: 0 };
  }

  function createBarrelShifterModel(x, z, mainColor, accentColor) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.52, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    base.position.y = 0.26; base.castShadow = true; base.receiveShadow = true;
    g.add(base);

    const drum = new THREE.Group();
    drum.position.set(0, 1.18, 0);
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.28, metalness: 0.35 })
    );
    cyl.rotation.z = Math.PI / 2; cyl.castShadow = true;
    drum.add(cyl);
    const ribMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.55 });
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 0.16), ribMat);
      const a = (i / 4) * Math.PI * 2;
      rib.position.set(0, Math.cos(a) * 0.72, Math.sin(a) * 0.72);
      drum.add(rib);
    }
    g.add(drum);
    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, drum, popTime: 0 };
  }

  function createCatapultModel(x, z, mainColor, accentColor) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.32, 0.52, 16),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })
    );
    base.position.y = 0.26; base.castShadow = true; base.receiveShadow = true;
    g.add(base);

    const pivot = new THREE.Group();
    pivot.position.set(0, 0.56, 0);
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 1.65, 0.26),
      new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.3 })
    );
    arm.position.set(0, 0.82, 0); arm.castShadow = true;
    const cup = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.35, 0.95),
      new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.45 })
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

  function createMuxModel(x, z, mainColor, accentColor) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.85, 1.5, 4),
      new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.32, metalness: 0.25 })
    );
    body.rotation.y = Math.PI / 4;
    body.position.y = 0.75; body.castShadow = true; body.receiveShadow = true;
    g.add(body);

    const rail0 = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.24, 1.5),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.9 })
    );
    rail0.position.set(-0.75, 1.56, 0.2);
    const rail1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.24, 1.5),
      new THREE.MeshStandardMaterial({ color: 0x475569, emissive: 0x0f172a, emissiveIntensity: 0.1 })
    );
    rail1.position.set(0.75, 1.56, 0.2);
    g.add(rail0, rail1);

    const selPivot = new THREE.Group();
    selPivot.position.set(0, 1.72, 0);
    const needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 1.45),
      new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.75 })
    );
    needle.position.z = 0.35;
    selPivot.add(needle);
    selPivot.rotation.y = -0.45;
    g.add(selPivot);

    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, selPivot, rail0, rail1, popTime: 0 };
  }

  function createSimdMuxModel(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 1.25, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.32, metalness: 0.35 })
    );
    deck.position.y = 0.62; deck.castShadow = true; deck.receiveShadow = true;
    g.add(deck);

    const lanePistons = [];
    const laneColors = [0x38bdf8, 0xf472b6, 0xfacc15, 0x34d399];
    for (let i = 0; i < 4; i++) {
      const lx = -2.25 + i * 1.5;
      const chute = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.28, 3.8),
        new THREE.MeshStandardMaterial({ color: laneColors[i], emissive: laneColors[i], emissiveIntensity: 0.45 })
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

    const archMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.35, metalness: 0.6 });
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.45), archMat);
    pL.position.set(-3.2, 1.6, -1.1);
    const pR = pL.clone(); pR.position.x = 3.2;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.55, 0.6), archMat);
    beam.position.set(0, 3.2, -1.1);
    g.add(pL, pR, beam);

    g.scale.setScalar(0.001);
    g.visible = false;
    scene.add(g);
    return { group: g, lanePistons, popTime: 0 };
  }

  function createShipDockModel(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.32, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45 })
    );
    deck.position.y = 0.16; deck.receiveShadow = true; deck.castShadow = true;
    g.add(deck);
    const archL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.9, 0.28), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32 }));
    archL.position.set(-1.5, 1.1, -1.0); archL.castShadow = true;
    const archR = archL.clone(); archR.position.x = 1.5;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.32, 0.4), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.28 }));
    bar.position.set(0, 2.05, -1.0); bar.castShadow = true;
    g.add(archL, archR, bar);
    scene.add(g);
    return g;
  }

  /* =========================================================================
     GLOBAL STATE, PLAYER & MK-IV SIMD MECH SUIT
     ========================================================================= */
  const state = {
    curIslandId: 0,
    maxUnlockedIsland: 0,
    overclockBonus: 0, // Additive (+0.5x per level, max +3.0x — prevents runaway 512x!)
    cash: 10,
    totalEarned: 0,
    capacity: 6,
    speed: 8.2,
    upgradeLv: 1,
    spawnerLv: 1,
    hasMoved: false,
    discovered: new Set(),
    botMode: 'auto',
    comboCount: 0,
    comboTimer: 0,
    shipped: {},
  };

  function currentIsland() { return ISLANDS[state.curIslandId]; }
  function globalMult() { return ISLANDS[state.maxUnlockedIsland].mult + state.overclockBonus; }

  const player = {
    char: createRobot({ bodyColor: 0x3b82f6, trimColor: 0x1d4ed8, eyeColor: 0x38bdf8, antennaColor: 0xfacc15, scale: 1.05 }),
    pos: new THREE.Vector3(-2.4, 0, 3.6),
    rotY: 0, walkCycle: 0, stack: [],
    pickupCooldown: 0, dropCooldown: 0, drainCooldown: 0,
    warnCooldown: 0,
  };
  player.char.root.position.copy(player.pos);

  const mech = {
    unlocked: false, piloted: false, boarding: false, reboardCooldown: 0,
    char: createMegaSuit(),
    pos: new THREE.Vector3(ISLANDS[3].cx + 9.5, 0, ISLANDS[3].cz + 5.5),
    rotY: -0.6, walkCycle: 0, hatchAngle: 1.15,
    boardPad: null, boardLabel: null,
  };
  mech.char.root.position.copy(mech.pos);
  mech.char.root.rotation.y = mech.rotY;

  function activeCapacity() {
    return mech.piloted ? Math.max(16, state.capacity * 3) : state.capacity;
  }

  function boardMech() {
    if (!mech.unlocked || mech.piloted || mech.boarding) return;
    mech.boarding = true;
    sfxMechBoard();
    const jumpStart = player.pos.clone();
    const chestPos = new THREE.Vector3(mech.pos.x, 1.85, mech.pos.z);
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
        spawnFloatText(new THREE.Vector3(mech.pos.x, 3.8, mech.pos.z), 'MK-IV SIMD MECH ONLINE! (4× GRAB)', '#fde047');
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
    if (mech.boardLabel) { mech.boardLabel.pos.set(mech.pos.x, 3.55, mech.pos.z); mech.boardLabel.visible = true; }
    document.getElementById('btn-eject-mech').classList.remove('active');
    spawnFloatText(new THREE.Vector3(player.pos.x, 2.2, player.pos.z), 'EJECTED MECH', '#38bdf8');
    updateHUD();
  }

  const spawners = [];
  const shipDocks = [];
  const machines = [];
  const unlockPads = [];
  const bots = [];

  function addSpawner(islandId, ox, oz, kind, maxItems = 6, baseInterval = 0.95, subText = '') {
    const isl = ISLANDS[islandId];
    const x = isl.cx + ox, z = isl.cz + oz;
    const sp = {
      islandId, kind,
      pos: new THREE.Vector3(x, 0, z),
      trayPos: new THREE.Vector3(x + 1.15, 0.35, z),
      items: [], maxItems, timer: 0, baseInterval,
    };
    spawners.push(sp);
    createSpawnerModel(x, z, kind);
    createFloorPad(x + 1.15, z, 1.5, 0x1e293b, BIT_DEF[kind].color);
    createWorldLabel(new THREE.Vector3(x, 1.75, z), `RAW ${BIT_DEF[kind].label}`, subText || `${BIT_DEF[kind].sub} input`);

    const initCount = baseInterval >= 3.0 ? 1 : Math.min(3, maxItems);
    for (let k = 0; k < initCount; k++) {
      const mesh = createBitMesh(kind);
      mesh.position.set(sp.trayPos.x + ((k % 2) - 0.5) * 0.72, 0.34 + Math.floor(k / 2) * 0.48, sp.trayPos.z);
      scene.add(mesh);
      sp.items.push({ kind, mesh, ready: true });
    }
  }

  function addShipDock(islandId, ox, oz) {
    const isl = ISLANDS[islandId];
    const x = isl.cx + ox, z = isl.cz + oz;
    const lbl = createWorldLabel(new THREE.Vector3(x, 2.55, z - 1.0), 'CPU ORDER', 'Loading...', 'portal');
    shipDocks.push({ islandId, pos: new THREE.Vector3(x, 0, z), dropPos: new THREE.Vector3(x, 0, z - 0.8), label: lbl });
    createShipDockModel(x, z);
    createFloorPad(x, z - 0.8, 2.0, 0x0f766e, 0x34d399);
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
      if (c) {
        d.label.tNode.textContent = `ORDER: ${c.short} (${isl.contractProg}/${c.qty})`;
        d.label.sNode.textContent = `$${Math.round(c.pay * globalMult()).toLocaleString()} each`;
      } else {
        d.label.tNode.textContent = 'SHIP & SELL';
        d.label.sNode.textContent = 'Island Mastered! Any crafted';
      }
    });
  }

  function addPad(cfg) {
    const pad = {
      id: cfg.id, islandId: cfg.islandId, title: cfg.title,
      pos: new THREE.Vector3(cfg.x, 0, cfg.z),
      radius: cfg.radius || 1.55,
      cost: cfg.cost, paid: 0, done: false,
      repeatable: !!cfg.repeatable, visible: !!cfg.visible,
      requiresMastery: cfg.requiresMastery !== undefined ? cfg.requiresMastery : null,
      reqShip: cfg.reqShip || null,
      onUnlock: cfg.onUnlock,
    };
    const colBg = cfg.isMech ? 0x7f1d1d : cfg.isBridge ? 0x064e3b : 0x0f172a;
    const colRing = cfg.isMech ? 0xfacc15 : cfg.isBridge ? 0x34d399 : 0xfacc15;
    const lblCls = cfg.isMech ? 'mech' : cfg.isBridge ? 'portal' : 'locked';
    pad.floor = createFloorPad(cfg.x, cfg.z, pad.radius, colBg, colRing);
    pad.ring = createProgressRing(cfg.x, cfg.z, pad.radius, colRing);
    pad.label = createWorldLabel(
      new THREE.Vector3(cfg.x, 0.95, cfg.z),
      cfg.title,
      pad.requiresMastery !== null
        ? `Complete LVL ${pad.requiresMastery + 1} Orders`
        : pad.reqShip
          ? `$${cfg.cost.toLocaleString()} · Ship ${pad.reqShip.qty}× ${pad.reqShip.label}`
          : `$${cfg.cost.toLocaleString()}`,
      lblCls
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
    const x = isl.cx + cfg.ox, z = isl.cz + cfg.oz;
    const isDual = cfg.type === 'and' || cfg.type === 'xor' || cfg.type === 'adder' || cfg.type === 'mux' || cfg.type === 'kb';
    const isSimd = cfg.type === 'simd';
    const isCatapult = cfg.type === 'catapult' || cfg.type === 'loop';

    let model;
    if (cfg.type === 'shift') model = createBarrelShifterModel(x, z, cfg.mainColor, cfg.accentColor);
    else if (isCatapult) model = createCatapultModel(x, z, cfg.mainColor, cfg.accentColor);
    else if (cfg.type === 'mux') model = createMuxModel(x, z, cfg.mainColor, cfg.accentColor);
    else if (isSimd) model = createSimdMuxModel(x, z);
    else model = createGateMachineModel(x, z, cfg.mainColor, cfg.accentColor, isDual);

    const m = {
      id: cfg.id, islandId: cfg.islandId, type: cfg.type, unlocked: false,
      pos: new THREE.Vector3(x, 0, z),
      inPos: (isDual || isSimd) ? null : new THREE.Vector3(x - 1.75, 0, z),
      inAPos: isDual ? new THREE.Vector3(x - 1.45, 0, z + 2.0) : null,
      inBPos: isDual ? new THREE.Vector3(x + 1.45, 0, z + 2.0) : null,
      selPos: cfg.type === 'mux' ? new THREE.Vector3(x, 0, z + 3.45) : null,
      simdFeedPos: isSimd ? new THREE.Vector3(x, 0, z + 3.2) : null,
      outPos: isSimd ? new THREE.Vector3(x, 0, z - 3.2) : isDual ? new THREE.Vector3(x + 2.7, 0, z) : new THREE.Vector3(x + 1.85, 0, z),
      inQueue: [], slotA: null, slotB: null,
      simdLanes: [null, null, null, null],
      muxSel: 0, selCooldown: 0,
      sourceMachineId: cfg.sourceMachineId || null,
      targetMachineId: cfg.targetMachineId || null,
      altTargetMachineId: cfg.altTargetMachineId || null,
      outItems: [], maxOut: isSimd ? 8 : 6, procTimer: 0,
      model,
      label: createWorldLabel(new THREE.Vector3(x, isSimd ? 3.8 : 2.55, z), cfg.title, cfg.sub, isSimd ? 'mech' : ''),
      labelA: isDual ? createWorldLabel(new THREE.Vector3(x - 1.45, 0.9, z + 2.0), cfg.inALbl || 'IN A', 'Empty') : null,
      labelB: isDual ? createWorldLabel(new THREE.Vector3(x + 1.45, 0.9, z + 2.0), cfg.inBLbl || 'IN B', 'Empty') : null,
      labelSel: cfg.type === 'mux' ? createWorldLabel(new THREE.Vector3(x, 0.9, z + 3.45), 'SEL = 0', 'Step to flip D0/D1', 'portal') : null,
      labelSimdFeed: isSimd ? createWorldLabel(new THREE.Vector3(x, 1.1, z + 3.2), 'MECH FEEDER (×4)', 'Requires MK-IV Suit', 'mech') : null,
    };
    m.label.visible = false;
    if (m.labelA) m.labelA.visible = false;
    if (m.labelB) m.labelB.visible = false;
    if (m.labelSel) m.labelSel.visible = false;
    if (m.labelSimdFeed) m.labelSimdFeed.visible = false;
    machines.push(m);

    addPad({
      id: cfg.id, islandId: cfg.islandId, title: cfg.padTitle, x, z, radius: isSimd ? 2.2 : isDual ? 1.65 : 1.5,
      cost: cfg.cost, visible: cfg.visible, isMech: isSimd,
      onUnlock: () => {
        m.unlocked = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        if (isSimd) {
          createFloorPad(m.simdFeedPos.x, m.simdFeedPos.z, 2.25, 0x7f1d1d, 0xfacc15);
          createFloorPad(m.outPos.x, m.outPos.z, 1.85, 0x0f172a, 0xf43f5e);
          m.labelSimdFeed.visible = true;
        } else if (isDual) {
          createFloorPad(m.inAPos.x, m.inAPos.z, 1.0, 0x1e293b, cfg.accentColor);
          createFloorPad(m.inBPos.x, m.inBPos.z, 1.0, 0x1e293b, cfg.accentColor);
          createFloorPad(m.outPos.x, m.outPos.z, 1.15, 0x0f172a, cfg.accentColor);
          m.labelA.visible = m.labelB.visible = true;
          if (m.selPos) {
            createFloorPad(m.selPos.x, m.selPos.z, 1.05, 0x064e3b, 0x34d399);
            m.labelSel.visible = true;
          }
        } else if (!isCatapult) {
          createFloorPad(m.inPos.x, m.inPos.z, 1.05, 0x1e293b, cfg.accentColor);
          createFloorPad(m.outPos.x, m.outPos.z, 1.1, 0x0f172a, cfg.accentColor);
        } else {
          createFloorPad(m.inPos.x, m.inPos.z, 1.0, 0x1e293b, cfg.accentColor);
        }
        m.label.visible = true;
        if (cfg.reveal) cfg.reveal.forEach(showPadById);
        spawnFloatText(new THREE.Vector3(x, 2.5, z), `${cfg.title} ONLINE!`, '#34d399');
        updateGoal();
      },
    });
  }

  function addBotHire(cfg) {
    const isl = ISLANDS[cfg.islandId];
    const x = isl.cx + cfg.ox, z = isl.cz + cfg.oz;
    const b = {
      id: cfg.id, islandId: cfg.islandId, role: cfg.role, active: false,
      char: createRobot({ bodyColor: cfg.bodyColor, trimColor: cfg.trimColor, eyeColor: cfg.eyeColor, antennaColor: cfg.antColor, scale: 0.88, hat: true }),
      pos: new THREE.Vector3(x, 0, z), rotY: 0, walkCycle: 0, stack: [], capacity: cfg.cap || 4, speed: cfg.speed || 6.4, cooldown: 0,
    };
    b.char.root.visible = false;
    b.char.root.position.copy(b.pos);
    bots.push(b);

    addPad({
      id: cfg.id, islandId: cfg.islandId, title: cfg.title, x, z, radius: 1.45, cost: cfg.cost, visible: cfg.visible,
      onUnlock: () => {
        b.active = true;
        b.char.root.visible = true;
        const activeCount = bots.filter((k) => k.active).length;
        document.getElementById('bot-count').textContent = String(activeCount);
        document.getElementById('bot-bar').classList.add('visible');
        spawnFloatText(new THREE.Vector3(x, 2.3, z), `${cfg.title.replace('HIRE ', '')} ONLINE!`, '#7dd3fc');
        updateGoal();
      },
    });
  }

  /* =========================================================================
     POPULATE ALL 4 ISLANDS WITH BALANCED COSTS & MASTERY-GATED BRIDGES
     ========================================================================= */
  // --- ISLAND 1: BIT SHED (22x20 at 0, 0) ---
  // Scarcity mechanic: 0s are abundant & fast; 1s are SCARCE & slow -> use NOT (!0=1) to manufacture 1s!
  addSpawner(0, -7.2, 3.8, '0', 8, 0.52, 'ABUNDANT · Fast');
  addSpawner(0, -7.2, -2.2, '1', 2, 4.2, 'SCARCE · Slow! Use NOT');
  addShipDock(0, -0.4, 7.6);
  addMachine({ id: 'not1', islandId: 0, type: 'not', ox: -0.4, oz: 1.6, cost: 25, visible: true, mainColor: 0x0d9488, accentColor: 0x2dd4bf, title: 'NOT GATE (!A)', sub: 'Flips 0↔1', padTitle: 'UNLOCK NOT GATE', reveal: ['and1', 'bot1'] });
  addMachine({ id: 'and1', islandId: 0, type: 'and', ox: -0.4, oz: -4.8, cost: 95, visible: false, mainColor: 0xd97706, accentColor: 0xfacc15, title: 'AND PRESS (A&B)', sub: '1 & 1 = 1 (else 0)', padTitle: 'UNLOCK AND PRESS', reveal: ['xor1'] });
  addMachine({ id: 'xor1', islandId: 0, type: 'xor', ox: 5.4, oz: -4.8, cost: 210, visible: false, mainColor: 0x7e22ce, accentColor: 0xc084fc, title: 'XOR FORGE (A^B)', sub: '1 ^ 0 = 1 (Different!)', padTitle: 'UNLOCK XOR FORGE' });
  addBotHire({ id: 'bot1', islandId: 0, role: 'ship', ox: 5.2, oz: 5.8, cost: 165, visible: false, title: 'HIRE SHIPPER BOT', bodyColor: 0x10b981, trimColor: 0x047857, eyeColor: 0xa7f3d0, antColor: 0xfacc15 });

  const UPGRADE_TIERS = [
    { cost: 65,   reqShip: { kinds: ['not1'], qty: 2, label: '1* (!0)' } },
    { cost: 170,  reqShip: { kinds: ['and1'], qty: 3, label: '1& (1&1)' } },
    { cost: 480,  reqShip: { kinds: ['num4'], qty: 3, label: '4 (100₂)' } },
    { cost: 1450, reqShip: { kinds: ['mux0', 'mux1'], qty: 3, label: 'MUX M0/M1' } },
    { cost: 4800, reqShip: { kinds: ['vec4'], qty: 2, label: 'VEC4 (SIMD)' } },
  ];
  const SPAWNER_TIERS = [
    { cost: 120,  reqShip: { kinds: ['xor1'], qty: 2, label: '1^ (1^0)' } },
    { cost: 420,  reqShip: { kinds: ['num8'], qty: 3, label: '8 (1000₂)' } },
    { cost: 1500, reqShip: { kinds: ['byte'], qty: 2, label: '255 (0xFF)' } },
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
    id: 'bridge12', islandId: 0, title: 'BRIDGE TO LVL 2 →', x: 9.0, z: 0, radius: 1.65, cost: 420, visible: true, isBridge: true, requiresMastery: 0,
    onUnlock: () => {
      openBridgeAndIsland(bridge1to2, 1);
      spawnFloatText(new THREE.Vector3(14, 2.6, 0), 'BRIDGE 1 OPEN! WALK EAST!', '#fb923c');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- ISLAND 2: BINARY MILL (26x24 at 30, 0) ---
  addSpawner(1, -9.2, 5.2, '1', 6, 1.0, '1₂ input');
  addSpawner(1, -9.2, -4.6, '1', 4, 1.8, '1₂ input');
  addShipDock(1, 0, 9.2);
  addMachine({ id: 'adder2', islandId: 1, type: 'adder', ox: -3.2, oz: 1.4, cost: 300, visible: true, mainColor: 0xea580c, accentColor: 0xfb923c, title: 'BINARY ADDER (+)', sub: '1 + 1 → 2 (10₂)', padTitle: 'UNLOCK ADDER', inALbl: 'ADD A', inBLbl: 'ADD B', reveal: ['shift2', 'catapult2', 'bot2'] });
  addMachine({ id: 'catapult2', islandId: 1, type: 'catapult', ox: 2.4, oz: 1.4, cost: 720, visible: false, mainColor: 0xf59e0b, accentColor: 0xfde047, title: 'ARC CATAPULT', sub: 'Flings 2s → Shifter!', padTitle: 'UNLOCK CATAPULT', sourceMachineId: 'adder2', targetMachineId: 'shift2' });
  addMachine({ id: 'shift2', islandId: 1, type: 'shift', ox: 7.2, oz: -5.2, cost: 520, visible: false, mainColor: 0xdb2777, accentColor: 0xf472b6, title: 'BARREL SHIFTER (<<1)', sub: 'Doubles: 2→4→8→16!', padTitle: 'UNLOCK SHIFTER' });
  addBotHire({ id: 'bot2', islandId: 1, role: 'feed', ox: 8.6, oz: 7.4, cost: 650, visible: false, title: 'HIRE FEEDER BOT', bodyColor: 0xf97316, trimColor: 0xc2410c, eyeColor: 0xfef08a, antColor: 0x38bdf8 });

  addPad({
    id: 'bridge23', islandId: 1, title: 'BRIDGE TO LVL 3 ↑', x: 30, z: -9.8, radius: 1.65, cost: 2200, visible: true, isBridge: true, requiresMastery: 1,
    onUnlock: () => {
      openBridgeAndIsland(bridge2to3, 2);
      spawnFloatText(new THREE.Vector3(30, 2.6, -15), 'BRIDGE 2 OPEN! BYTE MEGACORP!', '#22d3ee');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- ISLAND 3: BYTE MEGACORP (30x26 at 30, -31) ---
  addSpawner(2, 10.6, 5.4, 'num4', 8, 0.72, 'ABUNDANT 4');
  addSpawner(2, 10.6, -4.4, 'num8', 3, 3.6, 'SCARCE 8 · Shift 4s!');
  addShipDock(2, 0.2, 9.8);
  addMachine({ id: 'shift3', islandId: 2, type: 'shift', ox: 3.6, oz: 1.6, cost: 1400, visible: true, mainColor: 0xdb2777, accentColor: 0xf472b6, title: 'TURBO SHIFTER (<<1)', sub: '4→8→16→32→64', padTitle: 'UNLOCK SHIFTER', reveal: ['loop3', 'mux3', 'bot3'] });
  addMachine({ id: 'loop3', islandId: 2, type: 'loop', ox: 3.6, oz: -5.4, cost: 3100, visible: false, mainColor: 0x06b6d4, accentColor: 0x67e8f9, title: 'ARC LOOP FEEDER', sub: 'Loops <32 back, flings 32+ → MUX', padTitle: 'UNLOCK LOOP FEEDER', sourceMachineId: 'shift3', targetMachineId: 'shift3', altTargetMachineId: 'mux3' });
  addMachine({ id: 'mux3', islandId: 2, type: 'mux', ox: -5.6, oz: -4.6, cost: 2400, visible: false, mainColor: 0x4f46e5, accentColor: 0xfde047, title: '2:1 MULTIPLEXER', sub: 'SEL=0→M0 · SEL=1→M1 · 64→0xFF', padTitle: 'UNLOCK 2:1 MUX', inALbl: 'D0 IN', inBLbl: 'D1 IN' });
  addBotHire({ id: 'bot3', islandId: 2, role: 'shift', ox: -10.2, oz: 7.4, cost: 2800, visible: false, title: 'HIRE SHIFTER BOT', bodyColor: 0xa855f7, trimColor: 0x6b21a8, eyeColor: 0xf0abfc, antColor: 0xfde047, cap: 5, speed: 7.0 });

  addPad({
    id: 'bridge34', islandId: 2, title: '← BRIDGE TO LVL 4', x: 17.2, z: -31, radius: 1.65, cost: 9500, visible: true, isBridge: true, requiresMastery: 2,
    onUnlock: () => {
      openBridgeAndIsland(bridge3to4, 3);
      spawnFloatText(new THREE.Vector3(12, 2.8, -31), 'BRIDGE 3 OPEN! SIMD MECH FOUNDRY!', '#fde047');
      updateHUD(); updateGoal(); refreshDockLabels();
    },
  });

  // --- ISLAND 4: SIMD MECH FOUNDRY (34x30 at -8, -31) ---
  addSpawner(3, -12.2, 6.2, 'num16', 12, 0.62, 'ABUNDANT 16');
  addSpawner(3, -12.2, -5.2, 'num32', 6, 2.5, 'SCARCE 32');
  addShipDock(3, 0, 11.4);

  addPad({
    id: 'mechBay', islandId: 3, title: 'BUILD MK-IV MECH SUIT', x: ISLANDS[3].cx + 9.5, z: ISLANDS[3].cz + 5.5,
    radius: 2.1, cost: 6500, visible: true, isMech: true,
    onUnlock: () => {
      mech.unlocked = true;
      mech.char.root.visible = true;
      mech.boardPad = createFloorPad(mech.pos.x, mech.pos.z, 2.1, 0x7f1d1d, 0xfacc15);
      mech.boardLabel = createWorldLabel(new THREE.Vector3(mech.pos.x, 3.6, mech.pos.z), 'MK-IV SIMD MECH', 'Walk here to CLIMB IN!', 'mech');
      showPadById('simd4');
      showPadById('kb4');
      showPadById('overclock');
      sfxBridgeOpen();
      spawnFloatText(new THREE.Vector3(mech.pos.x, 3.8, mech.pos.z), 'MECH SUIT BUILT! WALK IN TO PILOT!', '#fde047');
      updateGoal();
    },
  });

  addMachine({ id: 'simd4', islandId: 3, type: 'simd', ox: -1.8, oz: -3.2, cost: 12000, visible: true, mainColor: 0x312e81, accentColor: 0xfacc15, title: '4-LANE SIMD MUX', sub: 'Mech feeds ×4 → VEC4 in 1 cycle!', padTitle: 'UNLOCK SIMD MUX' });
  addMachine({ id: 'kb4', islandId: 3, type: 'kb', ox: 9.2, oz: -6.8, cost: 18000, visible: false, mainColor: 0x0284c7, accentColor: 0x38bdf8, title: '1KB SERVER FORGE', sub: '2× 32/Byte → 1KB (1024)', padTitle: 'UNLOCK 1KB FORGE', inALbl: 'IN A', inBLbl: 'IN B' });
  addPad({
    id: 'overclock', islandId: 3, title: 'OVERCLOCK +0.5× ★', x: ISLANDS[3].cx - 11.5, z: ISLANDS[3].cz - 11.5, radius: 1.75, cost: 35000, visible: false, repeatable: true, isBridge: true,
    onUnlock: () => {
      const p = unlockPads.find((u) => u.id === 'overclock');
      state.overclockBonus = Math.min(3.5, state.overclockBonus + 0.5);
      sfxBridgeOpen();
      spawnFloatText(new THREE.Vector3(p.pos.x, 2.8, p.pos.z), `OVERCLOCK ×${globalMult().toFixed(1)}!`, '#34d399');
      if (state.overclockBonus >= 3.5) {
        p.done = true; setPadVisibility(p, false);
      } else {
        p.done = false; p.paid = 0; p.cost = Math.round(p.cost * 3.0);
        p.ring.setProgress(0); p.label.sNode.textContent = `$${p.cost.toLocaleString()}`;
      }
      updateHUD(); refreshDockLabels();
    },
  });

  /* =========================================================================
     HUD, CONTRACTS, GOALS & MODALS (Zero DOM injection)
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

  function addCash(rawAmount, worldPos, isScrap = false) {
    if (isScrap) {
      state.cash += rawAmount;
      state.totalEarned += rawAmount;
      sfxScrap();
      updateHUD();
      return;
    }
    state.comboCount = Math.min(8, state.comboCount + 1);
    state.comboTimer = 2.2;
    const comboMult = 1 + (state.comboCount >= 3 ? (state.comboCount - 2) * 0.08 : 0);
    const earned = Math.max(1, Math.round(rawAmount * globalMult() * comboMult));
    state.cash += earned;
    state.totalEarned += earned;
    sfxCoin(state.comboCount);
    spawnFloatText(worldPos, `+$${earned.toLocaleString()}`, comboMult > 1.15 ? '#fb923c' : '#fde047');
    updateHUD();
  }

  function deliverToDock(dock, kind) {
    const isl = ISLANDS[dock.islandId];
    const contract = getActiveContract(dock.islandId);
    const popPos = new THREE.Vector3(dock.pos.x, 2.2, dock.pos.z);

    if (contract) {
      if (contract.accept.includes(kind)) {
        state.shipped[kind] = (state.shipped[kind] || 0) + 1;
        addCash(contract.pay, popPos, false);
        isl.contractProg += 1;
        if (isl.contractProg >= contract.qty) {
          isl.contractIdx += 1;
          isl.contractProg = 0;
          sfxContractDone();
          if (isl.contractIdx >= isl.contracts.length) {
            isl.mastered = true;
            // Unlock the bridge pad on this island!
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
        // Reject wrong item into $1 scrap + teach why!
        addCash(1, popPos, true);
        spawnFloatText(popPos, `SCRAP +$1 (NEED ${contract.short}!)`, '#f87171');
      }
      return;
    }

    // Island already mastered: accept any crafted output from this island
    if (isl.postAccept.includes(kind)) {
      state.shipped[kind] = (state.shipped[kind] || 0) + 1;
      addCash(BIT_DEF[kind].value, popPos, false);
      refreshSkillPadLabels();
    } else {
      addCash(1, popPos, true);
      spawnFloatText(popPos, 'RAW SCRAP +$1 (CRAFT FIRST!)', '#94a3b8');
    }
  }

  function updateHUD() {
    cashEl.textContent = Math.floor(state.cash).toLocaleString();
    stackEl.textContent = `${player.stack.length} / ${activeCapacity()}`;
    logCountEl.textContent = `${state.discovered.size}/${LOGIC_RULES.length}`;

    const isl = currentIsland();
    stageBadgeEl.textContent = isl.badge;
    stageNameEl.textContent = mech.piloted ? `${isl.name} [MECH]` : isl.name;
    const m = globalMult();
    multValEl.textContent = `×${m % 1 === 0 ? m.toFixed(1) : m.toFixed(2)}`;

    // Progress bar reflects current island's Contract Mastery progress!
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
  }

  function updateGoal() {
    const isl = currentIsland();
    const c = getActiveContract(isl.id);
    if (c) {
      goalTextEl.textContent = `${c.title} (${isl.contractProg}/${c.qty}) — ${c.hint}`;
      return;
    }
    if (isl.id === 0 && !ISLANDS[1].unlocked) {
      goalTextEl.textContent = 'LVL 1 Mastered! Fund the East Bridge ($420) to walk to Binary Mill!';
    } else if (isl.id === 1 && !ISLANDS[2].unlocked) {
      goalTextEl.textContent = 'LVL 2 Mastered! Fund the North Bridge ($2,200) to reach Byte Megacorp!';
    } else if (isl.id === 2 && !ISLANDS[3].unlocked) {
      goalTextEl.textContent = 'LVL 3 Mastered! Fund the West Bridge ($9,500) to reach SIMD Mech Foundry!';
    } else if (isl.id === 3 && !mech.unlocked) {
      goalTextEl.textContent = 'Build the MK-IV SIMD Mech Suit ($6,500) to pilot it!';
    } else if (isl.id === 3 && !mech.piloted) {
      goalTextEl.textContent = 'Walk into the MK-IV Mech Suit & feed the 4-Lane SIMD Multiplexer!';
    } else {
      goalTextEl.textContent = 'ALL 4 CPU ISLANDS MASTERED! Keep scaling SIMD ×4 & Overclock!';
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
      h3.textContent = `${isl.badge} · ${isl.name} (${isl.w}×${isl.d}, ×${isl.mult})`;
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

  document.getElementById('btn-eject-mech').addEventListener('click', () => { ensureAudio(); ejectMech(); });

  const btnMute = document.getElementById('btn-mute');
  btnMute.addEventListener('click', () => {
    muted = !muted;
    btnMute.textContent = muted ? 'SFX OFF' : 'SFX';
    btnMute.classList.toggle('muted-off', muted);
    if (!muted) ensureAudio();
  });
  document.getElementById('btn-reset').addEventListener('click', () => window.location.reload());

  document.querySelectorAll('.bot-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      ensureAudio();
      state.botMode = btn.getAttribute('data-mode');
      document.querySelectorAll('.bot-chip').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      playTone(620, 0.08, 'triangle', 0.1);
    });
  });

  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    ensureAudio();
    if (e.code === 'KeyE' && mech.piloted) ejectMech();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  const joyBase = document.getElementById('joy-base');
  const joyKnob = document.getElementById('joy-knob');
  const joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, maxR: 42 };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#hud-chrome, #bot-bar, .modal-overlay')) return;
    ensureAudio();
    joy.active = true; joy.id = e.pointerId;
    joy.ox = e.clientX; joy.oy = e.clientY;
    joy.dx = 0; joy.dy = 0;
    joyBase.style.left = `${joy.ox}px`;
    joyBase.style.top = `${joy.oy}px`;
    joyBase.style.display = 'block';
    joyKnob.style.transform = 'translate(-50%, -50%)';
  });
  window.addEventListener('pointermove', (e) => {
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
    if (!joy.active || e.pointerId !== joy.id) return;
    joy.active = false; joy.dx = 0; joy.dy = 0;
    joyBase.style.display = 'none';
  }
  window.addEventListener('pointerup', stopJoy);
  window.addEventListener('pointercancel', stopJoy);

  /* =========================================================================
     STACK, TRAY & INTERACTIONS
     ========================================================================= */
  function getStackSlotWorld(actor, idx) {
    const isMechMode = actor === player && mech.piloted;
    if (isMechMode) {
      const layer = Math.floor(idx / 4);
      const col = (idx % 2) - 0.5;
      const row = Math.floor((idx % 4) / 2);
      const backDist = 1.25 + row * 0.72;
      const sinY = Math.sin(actor.rotY), cosY = Math.cos(actor.rotY);
      const bx = actor.pos.x - sinY * backDist + cosY * (col * 0.78);
      const bz = actor.pos.z - cosY * backDist - sinY * (col * 0.78);
      return new THREE.Vector3(bx, 1.68 + layer * 0.5, bz);
    }
    const backX = actor.pos.x - Math.sin(actor.rotY) * 0.68;
    const backZ = actor.pos.z - Math.cos(actor.rotY) * 0.68;
    return new THREE.Vector3(backX, 1.05 + idx * 0.47, backZ);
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
    const isMechMode = actor === player && mech.piloted;
    if (isMechMode) {
      for (let i = 0; i < actor.stack.length; i++) {
        const it = actor.stack[i];
        const target = getStackSlotWorld(actor, i);
        const layer = Math.floor(i / 4);
        const alpha = 1 - Math.exp(-Math.max(8, 22 - layer * 1.4) * dt);
        it.x += (target.x - it.x) * alpha;
        it.z += (target.z - it.z) * alpha;
        it.mesh.position.set(it.x, target.y, it.z);
        it.mesh.rotation.y = actor.rotY;
        it.mesh.rotation.z = (target.x - it.x) * -0.35;
        it.mesh.rotation.x = (target.z - it.z) * 0.35;
      }
      return;
    }
    const baseBackX = actor.pos.x - Math.sin(actor.rotY) * 0.68;
    const baseBackZ = actor.pos.z - Math.cos(actor.rotY) * 0.68;
    let prevX = baseBackX, prevZ = baseBackZ;
    for (let i = 0; i < actor.stack.length; i++) {
      const it = actor.stack[i];
      const alpha = 1 - Math.exp(-Math.max(7.5, 22 - i * 0.85) * dt);
      it.x += (prevX - it.x) * alpha;
      it.z += (prevZ - it.z) * alpha;
      it.mesh.position.set(it.x, 1.05 + i * 0.47, it.z);
      it.mesh.rotation.y = actor.rotY;
      it.mesh.rotation.z = (prevX - it.x) * -0.45;
      it.mesh.rotation.x = (prevZ - it.z) * 0.45;
      prevX = it.x; prevZ = it.z;
    }
  }

  function pushOutputTray(arr, kind, originPos, trayPos, arcH = 1.65) {
    const mesh = createBitMesh(kind);
    const idx = arr.length;
    const target = new THREE.Vector3(trayPos.x + ((idx % 2) - 0.5) * 0.78, 0.36 + Math.floor(idx / 2) * 0.5, trayPos.z);
    const entry = { kind, mesh, ready: false };
    arr.push(entry);
    launchFlyItem(mesh, originPos, target, 0.28, arcH, () => { mesh.position.copy(target); entry.ready = true; });
  }

  function takeOutputTray(arr, actor, maxCount = 1) {
    let taken = 0;
    for (let i = arr.length - 1; i >= 0 && taken < maxCount; i--) {
      if (arr[i].ready) {
        const entry = arr.splice(i, 1)[0];
        const from = entry.mesh.position.clone();
        scene.remove(entry.mesh);
        addToStack(actor, entry.kind, from);
        taken += 1;
      }
    }
    return taken > 0;
  }

  function dist2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  function machineInputFilter(type) {
    if (type === 'not') return (it) => it.kind === '0' || it.kind === '1';
    if (type === 'and' || type === 'xor' || type === 'adder') return (it) => BIT_DEF[it.kind].num <= 1;
    if (type === 'shift' || type === 'catapult' || type === 'loop') return (it) => isShiftable(it.kind);
    if (type === 'mux') return (it) => isMuxInput(it.kind);
    if (type === 'kb') return (it) => it.kind === 'num32' || it.kind === 'num64' || it.kind === 'byte';
    if (type === 'simd') return (it) => isSimdInput(it.kind);
    return () => true;
  }

  function handleInteractions(actor, isPlayer, dt) {
    const cap = isPlayer ? activeCapacity() : actor.capacity;
    const isMech = isPlayer && mech.piloted;
    const grabBatch = isMech ? 4 : 1;
    const reachBonus = isMech ? 0.65 : 0;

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

    // 0. Climb into Mech Suit
    if (isPlayer && mech.unlocked && !mech.piloted && !mech.boarding && mech.reboardCooldown <= 0) {
      if (dist2D(actor.pos, mech.pos) < 1.95) {
        boardMech();
        return;
      }
    }

    // 1. Spawners
    if (canPick && actor.stack.length < cap) {
      for (const sp of spawners) {
        if (!ISLANDS[sp.islandId].unlocked) continue;
        if (dist2D(actor.pos, { x: sp.pos.x + 1.15, z: sp.pos.z }) < 1.7 + reachBonus && sp.items.length > 0) {
          const room = cap - actor.stack.length;
          if (takeOutputTray(sp.items, actor, Math.min(grabBatch, room))) {
            if (isPlayer) actor.pickupCooldown = isMech ? 0.22 : 0.11; else actor.cooldown = 0.18;
            break;
          }
        }
      }
    }

    // 2. Contract Ship Docks
    if (canDrop && actor.stack.length > 0) {
      for (const dock of shipDocks) {
        if (!ISLANDS[dock.islandId].unlocked) continue;
        if (dist2D(actor.pos, dock.dropPos) < 2.25 + reachBonus) {
          const dumpCount = Math.min(grabBatch, actor.stack.length);
          for (let k = 0; k < dumpCount; k++) {
            const popped = popFromStack(actor);
            if (popped) {
              const fly = createBitMesh(popped.kind);
              const kindCopy = popped.kind;
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(dock.pos.x, 0.75, dock.pos.z), 0.22, 1.85, () => {
                scene.remove(fly);
                deliverToDock(dock, kindCopy);
              });
            }
          }
          if (isPlayer) actor.dropCooldown = isMech ? 0.2 : 0.12; else actor.cooldown = 0.16;
          break;
        }
      }
    }

    // 3. Machines
    for (const m of machines) {
      if (!m.unlocked) continue;
      const filterFn = machineInputFilter(m.type);

      // MUX SEL toggle floor pad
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

      // 4-LANE SIMD MULTIPLEXER (MECH ONLY)
      if (m.type === 'simd') {
        if (isPlayer && dist2D(actor.pos, m.simdFeedPos) < 2.35 + reachBonus) {
          if (!mech.piloted) {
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
        if (canPick && actor.stack.length < cap && m.outItems.length > 0 && dist2D(actor.pos, m.outPos) < 2.1 + reachBonus) {
          if (takeOutputTray(m.outItems, actor, Math.min(grabBatch, cap - actor.stack.length))) {
            if (isPlayer) actor.pickupCooldown = 0.16; else actor.cooldown = 0.18;
          }
        }
        continue;
      }

      if (m.inPos) {
        if (canDrop && actor.stack.length > 0 && m.inQueue.length < 6 && dist2D(actor.pos, m.inPos) < 1.4 + reachBonus) {
          const popped = popFromStack(actor, filterFn);
          if (popped) {
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.pos.x, 1.2, m.pos.z), 0.2, 1.4, () => { scene.remove(fly); m.inQueue.push(popped.kind); });
            if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.14; } else actor.cooldown = 0.2;
          }
        }
      } else {
        if (canDrop && actor.stack.length > 0) {
          if (m.slotA === null && dist2D(actor.pos, m.inAPos) < 1.3 + reachBonus) {
            const popped = popFromStack(actor, filterFn);
            if (popped) {
              m.slotA = popped.kind; m.labelA.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`;
              const fly = createBitMesh(popped.kind);
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.inAPos.x, 0.85, m.inAPos.z), 0.19, 1.25, () => scene.remove(fly));
              if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.18; } else actor.cooldown = 0.22;
            }
          } else if (m.slotB === null && dist2D(actor.pos, m.inBPos) < 1.3 + reachBonus) {
            const popped = popFromStack(actor, filterFn);
            if (popped) {
              m.slotB = popped.kind; m.labelB.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`;
              const fly = createBitMesh(popped.kind);
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.inBPos.x, 0.85, m.inBPos.z), 0.19, 1.25, () => scene.remove(fly));
              if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.18; } else actor.cooldown = 0.22;
            }
          }
        }
      }

      if (m.type !== 'catapult' && m.type !== 'loop') {
        if (canPick && actor.stack.length < cap && m.outItems.length > 0 && dist2D(actor.pos, m.outPos) < 1.55 + reachBonus) {
          if (takeOutputTray(m.outItems, actor, Math.min(grabBatch, cap - actor.stack.length))) {
            if (isPlayer) actor.pickupCooldown = 0.12; else actor.cooldown = 0.18;
          }
        }
      }
    }

    // 4. Unlock & Mastery-Gated Bridge Pads (Player only)
    if (isPlayer && actor.drainCooldown <= 0) {
      for (const pad of unlockPads) {
        if (!pad.visible || pad.done || !ISLANDS[pad.islandId].unlocked) continue;
        if (dist2D(actor.pos, pad.pos) < pad.radius + 0.45 + reachBonus) {
          // Check Skill-Tree Shipped Resource Gate!
          if (pad.reqShip && shippedCount(pad.reqShip.kinds) < pad.reqShip.qty) {
            if (actor.warnCooldown <= 0) {
              actor.warnCooldown = 1.5;
              sfxGateZero();
              const need = pad.reqShip.qty - shippedCount(pad.reqShip.kinds);
              spawnFloatText(new THREE.Vector3(pad.pos.x, 2.2, pad.pos.z), `SHIP ${need} MORE ${pad.reqShip.label} FIRST!`, '#f87171');
            }
            break;
          }
          // Check Mastery Gate for Bridges!
          if (pad.requiresMastery !== null && !ISLANDS[pad.requiresMastery].mastered) {
            if (actor.warnCooldown <= 0) {
              actor.warnCooldown = 1.6;
              sfxGateZero();
              const c = getActiveContract(pad.requiresMastery);
              spawnFloatText(new THREE.Vector3(pad.pos.x, 2.2, pad.pos.z), `FINISH ORDERS FIRST: ${c ? c.short : ''}`, '#f87171');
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

            const coin = new THREE.Mesh(coinGeo, coinMat);
            launchFlyItem(coin, new THREE.Vector3(actor.pos.x, isMech ? 2.2 : 1.2, actor.pos.z), new THREE.Vector3(pad.pos.x, 0.2, pad.pos.z), 0.18, 1.45, () => scene.remove(coin));

            if (pad.paid >= pad.cost) {
              sfxUnlock();
              if (!pad.repeatable) { pad.done = true; setPadVisibility(pad, false); }
              pad.onUnlock();
            }
            break;
          }
        }
      }
    }
  }

  /* =========================================================================
     ISLAND-LOCAL ROBOT AI (Respects active Contracts — never blindly dumps raw!)
     ========================================================================= */
  function pickBotTarget(b) {
    const mode = state.botMode === 'auto' ? b.role : state.botMode;
    const dock = shipDocks.find((d) => d.islandId === b.islandId);
    const isl = ISLANDS[b.islandId];
    const activeC = getActiveContract(b.islandId);
    const wantList = activeC ? activeC.accept : isl.postAccept;
    const localMachines = machines.filter((m) => m.islandId === b.islandId && m.unlocked && m.type !== 'catapult' && m.type !== 'loop' && m.type !== 'simd');
    const localSpawners = spawners.filter((s) => s.islandId === b.islandId);

    // Always ship if carrying something the dock wants!
    if (b.stack.some((it) => wantList.includes(it.kind))) return dock.dropPos;

    if (mode === 'ship') {
      for (let i = localMachines.length - 1; i >= 0; i--) {
        if (localMachines[i].outItems.some((o) => o.ready && wantList.includes(o.kind))) return localMachines[i].outPos;
      }
      if (b.stack.length > 0) return dock.dropPos;
      return localMachines[0] ? localMachines[0].outPos : dock.dropPos;
    }

    // Feed machines!
    for (const m of localMachines) {
      const f = machineInputFilter(m.type);
      if (b.stack.some(f)) {
        if (m.inPos && m.inQueue.length < 3) return m.inPos;
        if (!m.inPos && m.slotA === null) return m.inAPos;
        if (!m.inPos && m.slotB === null) return m.inBPos;
      }
    }
    if (b.stack.length >= b.capacity) return dock.dropPos;
    for (let i = localMachines.length - 1; i >= 0; i--) {
      if (localMachines[i].outItems.some((o) => o.ready && wantList.includes(o.kind))) return localMachines[i].outPos;
    }
    return new THREE.Vector3(localSpawners[0].pos.x + 1.15, 0, localSpawners[0].pos.z);
  }

  function updateBots(dt) {
    bots.forEach((b) => {
      if (!b.active) return;
      const target = pickBotTarget(b);
      let moving = false;
      if (target) {
        const dx = target.x - b.pos.x, dz = target.z - b.pos.z, d = Math.hypot(dx, dz);
        if (d > 0.45) {
          moving = true;
          const step = Math.min(d, b.speed * dt);
          b.pos.x += (dx / d) * step;
          b.pos.z += (dz / d) * step;
          b.rotY = Math.atan2(dx, dz);
          b.walkCycle += dt * 12;
        }
      }
      b.char.root.position.copy(b.pos);
      b.char.root.rotation.y = b.rotY;
      animateRobot(b.char, moving, b.walkCycle, dt);
      handleInteractions(b, false, dt);
      updateWobbleStack(b, dt);
    });
  }

  /* =========================================================================
     MACHINES, CATAPULT ARC/LOOP THROWERS, REAL 2:1 MUX, SIMD & BRIDGES
     ========================================================================= */
  function animatePopIn(modelObj, dt) {
    if (modelObj.popTime > 0 && modelObj.popTime < 1) {
      modelObj.popTime = Math.min(1, modelObj.popTime + dt * 3.0);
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
          pushOutputTray(sp.items, sp.kind, new THREE.Vector3(sp.pos.x - 0.5, 1.3, sp.pos.z - 0.5), sp.trayPos);
        }
      }
    });

    machines.forEach((m) => {
      if (!m.unlocked) return;
      animatePopIn(m.model, dt);

      if ((m.type === 'catapult' || m.type === 'loop') && m.model.armPivot) {
        m.model.kick = Math.max(0, m.model.kick - dt * 3.8);
        m.model.armPivot.rotation.x = -0.55 + Math.sin(m.model.kick * Math.PI) * 1.55;
      }

      if (m.type === 'mux') {
        const targetAng = m.muxSel === 0 ? -0.45 : 0.45;
        m.model.selPivot.rotation.y += (targetAng - m.model.selPivot.rotation.y) * Math.min(1, dt * 14);
        m.model.rail0.material.emissiveIntensity = m.muxSel === 0 ? 1.0 : 0.1;
        m.model.rail1.material.emissiveIntensity = m.muxSel === 1 ? 1.0 : 0.1;
        m.model.rail0.material.color.setHex(m.muxSel === 0 ? 0x38bdf8 : 0x475569);
        m.model.rail1.material.color.setHex(m.muxSel === 1 ? 0xf472b6 : 0x475569);
      }

      if (m.type === 'not' && m.inQueue.length > 0 && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 10) * 0.22;
        if (m.procTimer >= 0.45) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          const b = bitVal(m.inQueue.shift());
          pushOutputTray(m.outItems, b === 0 ? 'not1' : 'not0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          sfxGateOk();
          recordRule(b === 0 ? 'NOT_0' : 'NOT_1', new THREE.Vector3(m.pos.x, 2.3, m.pos.z), `NOT ${b} → ${b ? 0 : 1}`, '#34d399');
        }
      } else if (m.type === 'and' && m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const res = a & b;
          pushOutputTray(m.outItems, res ? 'and1' : 'and0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (res) sfxGateOk(); else sfxGateZero();
          const rk = `AND_${a}${b}`;
          const msg = res ? '1 & 1 = 1! (BOTH 1)' : `${a} & ${b} = 0 (NEED TWO 1s!)`;
          if (LOGIC_RULES.some((r) => r.id === rk)) recordRule(rk, new THREE.Vector3(m.pos.x, 2.4, m.pos.z), msg, res ? '#fde047' : '#f87171');
          else spawnFloatText(new THREE.Vector3(m.pos.x, 2.4, m.pos.z), msg, '#f87171');
        }
      } else if (m.type === 'xor' && m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const res = a ^ b;
          pushOutputTray(m.outItems, res ? 'xor1' : 'xor0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (res) sfxGateOk(); else sfxGateZero();
          const msg = res ? `${a} ^ ${b} = 1! (DIFFERENT!)` : `${a} ^ ${b} = 0 (SAME = 0!)`;
          recordRule(a !== b ? 'XOR_01' : 'XOR_11', new THREE.Vector3(m.pos.x, 2.4, m.pos.z), msg, res ? '#e9d5ff' : '#f87171');
        }
      } else if (m.type === 'adder' && m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const sum = a + b;
          pushOutputTray(m.outItems, sum === 2 ? 'num2' : sum === 1 ? '1' : '0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (sum === 2) { sfxGateOk(); recordRule('ADD_11', new THREE.Vector3(m.pos.x, 2.5, m.pos.z), '1 + 1 = 2 (10₂)!', '#fb923c'); }
          else { sfxGateZero(); spawnFloatText(new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} + ${b} = ${sum}`, '#cbd5e1'); }
        }
      } else if (m.type === 'shift') {
        if (m.inQueue.length > 0 && m.outItems.length < m.maxOut) {
          m.procTimer += dt;
          if (m.model.drum) m.model.drum.rotation.x += dt * 13;
          if (m.procTimer >= 0.48) {
            m.procTimer = 0;
            const inp = m.inQueue.shift();
            const map = {
              num2:  { next: 'num4',  rule: 'SHL_2',  txt: '2 << 1 = 4 (100₂)!',   col: '#f472b6' },
              num4:  { next: 'num8',  rule: 'SHL_4',  txt: '4 << 1 = 8 (1000₂)!',  col: '#a78bfa' },
              num8:  { next: 'num16', rule: 'SHL_8',  txt: '8 << 1 = 16 (10000₂)!', col: '#22d3ee' },
              num16: { next: 'num32', rule: 'SHL_16', txt: '16 << 1 = 32 (2⁵)!',   col: '#4ade80' },
              num32: { next: 'num64', rule: null,     txt: '32 << 1 = 64 (2⁶)!',   col: '#f87171' },
            };
            const e = map[inp];
            if (e) {
              pushOutputTray(m.outItems, e.next, new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
              sfxGateOk();
              if (e.rule) recordRule(e.rule, new THREE.Vector3(m.pos.x, 2.5, m.pos.z), e.txt, e.col);
              else spawnFloatText(new THREE.Vector3(m.pos.x, 2.5, m.pos.z), e.txt, e.col);
            }
          }
        } else if (m.model.drum) {
          m.model.drum.rotation.x += dt * 0.9;
        }
      } else if (m.type === 'catapult' || m.type === 'loop') {
        m.procTimer += dt;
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
            sfxLaunch();
            const tgt = machines.find((k) => k.id === m.targetMachineId && k.unlocked);
            const alt = m.altTargetMachineId ? machines.find((k) => k.id === m.altTargetMachineId && k.unlocked) : null;

            if (m.type === 'loop' && BIT_DEF[pkgKind].num >= 32 && alt && (alt.slotA === null || alt.slotB === null)) {
              const useA = alt.muxSel === 0 ? (alt.slotA === null) : (alt.slotB !== null);
              const dest = useA ? alt.inAPos : alt.inBPos;
              const fly = createBitMesh(pkgKind);
              launchFlyItem(fly, launchFrom, new THREE.Vector3(dest.x, 1.0, dest.z), 0.72, 6.2, () => {
                scene.remove(fly);
                if (useA && alt.slotA === null) { alt.slotA = pkgKind; alt.labelA.sNode.textContent = `Loaded: ${BIT_DEF[pkgKind].label}`; }
                else if (alt.slotB === null) { alt.slotB = pkgKind; alt.labelB.sNode.textContent = `Loaded: ${BIT_DEF[pkgKind].label}`; }
              });
              spawnFloatText(new THREE.Vector3(m.pos.x, 2.7, m.pos.z), `FLUNG ${BIT_DEF[pkgKind].label} → MUX!`, '#fde047');
            } else if (tgt && tgt.inQueue.length < 6) {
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
        const chosen = m.muxSel === 0 ? m.slotA : m.slotB;
        if (chosen !== null && m.outItems.length < m.maxOut) {
          m.procTimer += dt;
          if (m.procTimer >= 0.54) {
            m.procTimer = 0;
            const valNum = BIT_DEF[chosen].num;
            if (m.muxSel === 0) { m.slotA = null; m.labelA.sNode.textContent = 'Empty'; }
            else { m.slotB = null; m.labelB.sNode.textContent = 'Empty'; }
            // Real 2:1 MUX routing: outputs M0 (SEL=0), M1 (SEL=1), or 0xFF Byte when fed a 64!
            const outKind = valNum >= 64 ? 'byte' : (m.muxSel === 0 ? 'mux0' : 'mux1');
            pushOutputTray(m.outItems, outKind, new THREE.Vector3(m.pos.x, 1.7, m.pos.z), m.outPos, 2.4);
            sfxUnlock();
            if (outKind === 'byte') {
              recordRule('BYTE_FF', new THREE.Vector3(m.pos.x, 2.9, m.pos.z), 'MUX PACKED 0xFF BYTE!', '#fde047');
            } else if (m.muxSel === 0) {
              recordRule('MUX_SEL0', new THREE.Vector3(m.pos.x, 2.9, m.pos.z), 'SEL=0 → ROUTED D0 (M0)!', '#38bdf8');
            } else {
              recordRule('MUX_SEL1', new THREE.Vector3(m.pos.x, 2.9, m.pos.z), 'SEL=1 → ROUTED D1 (M1)!', '#f472b6');
            }
          }
        }
      } else if (m.type === 'kb' && m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 8) * 0.3;
        if (m.procTimer >= 0.6) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          pushOutputTray(m.outItems, 'kb', new THREE.Vector3(m.pos.x, 1.5, m.pos.z), m.outPos);
          sfxBridgeOpen();
          recordRule('KB_1024', new THREE.Vector3(m.pos.x, 2.7, m.pos.z), '1KB = 1024 (2¹⁰)!', '#38bdf8');
        }
      } else if (m.type === 'simd') {
        const allLoaded = m.simdLanes.every((x) => x !== null);
        if (allLoaded && m.outItems.length < m.maxOut) {
          m.procTimer += dt;
          m.model.lanePistons.forEach((p, idx) => {
            p.position.y = 1.95 - Math.sin(m.procTimer * 14 + idx * 0.4) * 0.35;
          });
          if (m.procTimer >= 0.65) {
            m.procTimer = 0;
            m.model.lanePistons.forEach((p) => { p.position.y = 1.95; });
            m.simdLanes = [null, null, null, null];
            m.labelSimdFeed.sNode.textContent = 'Loaded 0/4 Lanes';
            pushOutputTray(m.outItems, 'vec4', new THREE.Vector3(m.pos.x, 2.4, m.pos.z), m.outPos, 3.6);
            sfxSimdBlast();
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

  function tick(now) {
    animId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) { state.comboCount = 0; updateHUD(); }
    }

    const targetZoom = mech.piloted ? 1.32 : 1.0;
    if (Math.abs(currentZoom - targetZoom) > 0.002) {
      currentZoom += (targetZoom - currentZoom) * Math.min(1, dt * 5.0);
      applyCameraFrustum();
    }

    if (mech.unlocked) {
      const targetHatch = mech.piloted ? 0.0 : 1.15;
      mech.hatchAngle += (targetHatch - mech.hatchAngle) * Math.min(1, dt * 8.0);
      mech.char.hatchPivot.rotation.x = mech.hatchAngle;
    }

    let ix = joy.dx, iy = joy.dy;
    if (keys.KeyW || keys.ArrowUp) iy -= 1;
    if (keys.KeyS || keys.ArrowDown) iy += 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;

    const mag = Math.hypot(ix, iy);
    const moving = !mech.boarding && mag > 0.05;
    if (moving) {
      if (!state.hasMoved) { state.hasMoved = true; hintPillEl.classList.add('hidden'); }
      const nx = ix / Math.max(1, mag), ny = iy / Math.max(1, mag);
      const wx = (nx + ny) * 0.7071, wz = (ny - nx) * 0.7071;
      const moveSpeed = mech.piloted ? state.speed * 1.12 : state.speed;
      const tryX = player.pos.x + wx * moveSpeed * dt;
      const tryZ = player.pos.z + wz * moveSpeed * dt;
      if (isPointWalkable(tryX, tryZ)) {
        player.pos.x = tryX; player.pos.z = tryZ;
      } else if (isPointWalkable(tryX, player.pos.z)) {
        player.pos.x = tryX;
      } else if (isPointWalkable(player.pos.x, tryZ)) {
        player.pos.z = tryZ;
      }

      const targetRot = Math.atan2(wx, wz);
      let diff = targetRot - player.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.rotY += diff * Math.min(1, dt * (mech.piloted ? 10 : 15));
      player.walkCycle += dt * (mech.piloted ? 9.5 : 14);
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

    if (mech.piloted) {
      mech.pos.copy(player.pos);
      mech.rotY = player.rotY;
      mech.char.root.position.copy(mech.pos);
      mech.char.root.rotation.y = mech.rotY;
      animateRobot(mech.char, moving, player.walkCycle, dt, 1.68, true);
    } else if (!mech.boarding) {
      player.char.root.position.copy(player.pos);
      player.char.root.rotation.y = player.rotY;
      animateRobot(player.char, moving, player.walkCycle, dt, 0.78, false);
      if (mech.unlocked) animateRobot(mech.char, false, 0, dt, 1.68, true);
    }

    const desiredCamX = player.pos.x + camOffset.x;
    const desiredCamZ = player.pos.z + camOffset.z;
    camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, dt * 6.0);
    camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, dt * 6.0);
    camera.lookAt(camera.position.x - camOffset.x, 0, camera.position.z - camOffset.z);

    dirLight.position.set(player.pos.x + 18, 36, player.pos.z + 16);
    dirLight.target.position.set(player.pos.x, 0, player.pos.z);

    if (!mech.boarding) handleInteractions(player, true, dt);
    updateWobbleStack(player, dt);
    updateMachines(dt);
    updateBots(dt);
    updateBridges(dt);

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

    renderer.render(scene, camera);

    const vw = window.innerWidth, vh = window.innerHeight;
    for (const lbl of worldLabels) {
      if (!lbl.visible) { lbl.el.style.display = 'none'; continue; }
      const sc = projectToScreen(lbl.pos);
      if (sc.x < -90 || sc.x > vw + 90 || sc.y < -60 || sc.y > vh + 60) {
        lbl.el.style.display = 'none';
        continue;
      }
      lbl.el.style.display = 'block';
      lbl.el.style.left = `${sc.x}px`;
      lbl.el.style.top = `${sc.y}px`;
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.t += dt;
      const p = ft.t / ft.dur;
      if (p >= 1) { ft.el.remove(); floatingTexts.splice(i, 1); continue; }
      ft.pos.y += dt * 1.45;
      const sc = projectToScreen(ft.pos);
      ft.el.style.left = `${sc.x}px`;
      ft.el.style.top = `${sc.y}px`;
      ft.el.style.opacity = String(1 - p * p);
    }
  }

  refreshDockLabels();
  refreshSkillPadLabels();
  updateHUD();
  updateGoal();
  if (animId) cancelAnimationFrame(animId);
  lastTime = performance.now();
  animId = requestAnimationFrame(tick);
})();
