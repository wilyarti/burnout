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

  function sfxPickup(n) { const b = 360 + Math.min(n, 18) * 34; playTone(b, 0.08, 'triangle', 0.1, b * 1.24); }
  function sfxDrop() { playTone(300, 0.075, 'sine', 0.09, 210); }
  function sfxCoin(c = 1) { const f = 820 + Math.min(c, 8) * 75; playTone(f, 0.07, 'sine', 0.085, f * 1.38); }
  function sfxGateOk() {
    playTone(523.25, 0.085, 'triangle', 0.11);
    setTimeout(() => playTone(659.25, 0.1, 'triangle', 0.11), 50);
    setTimeout(() => playTone(783.99, 0.13, 'triangle', 0.12), 100);
  }
  function sfxGateZero() { playTone(220, 0.1, 'sawtooth', 0.055, 175); }
  function sfxUnlock() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => playTone(f, 0.18, 'triangle', 0.13), i * 60));
  }
  function sfxBridgeOpen() {
    [392, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((f, i) => setTimeout(() => playTone(f, 0.22, 'triangle', 0.14), i * 65));
  }

  /* =========================================================================
     BINARY NUMBER & LOGIC CHIP TIERS
     ========================================================================= */
  const BIT_DEF = {
    '0':     { label: '0',   sub: '0₂',     color: 0x38bdf8, text: '#e0f2fe', value: 2,    emissive: 0x0369a1, num: 0 },
    '1':     { label: '1',   sub: '1₂',     color: 0xf59e0b, text: '#fef3c7', value: 3,    emissive: 0xb45309, num: 1 },
    'not1':  { label: '1*',  sub: '!0',     color: 0x10b981, text: '#d1fae5', value: 8,    emissive: 0x047857, num: 1 },
    'not0':  { label: '0*',  sub: '!1',     color: 0x2dd4bf, text: '#ccfbf1', value: 8,    emissive: 0x0f766e, num: 0 },
    'and1':  { label: '1&',  sub: '1&1',    color: 0xfacc15, text: '#fef9c3', value: 22,   emissive: 0xa16207, num: 1 },
    'and0':  { label: '0&',  sub: '0',      color: 0x64748b, text: '#e2e8f0', value: 5,    emissive: 0x334155, num: 0 },
    'xor1':  { label: '1^',  sub: '1^0',    color: 0xc084fc, text: '#f3e8ff', value: 34,   emissive: 0x7e22ce, num: 1 },
    'xor0':  { label: '0^',  sub: '0',      color: 0x64748b, text: '#e2e8f0', value: 6,    emissive: 0x334155, num: 0 },
    'num2':  { label: '2',   sub: '10₂',    color: 0xf97316, text: '#ffedd5', value: 45,   emissive: 0xc2410c, num: 2 },
    'num4':  { label: '4',   sub: '100₂',   color: 0xec4899, text: '#fce7f3', value: 95,   emissive: 0xbe185d, num: 4 },
    'num8':  { label: '8',   sub: '1000₂',  color: 0x8b5cf6, text: '#ede9fe', value: 210,  emissive: 0x6d28d9, num: 8 },
    'num16': { label: '16',  sub: '10000₂', color: 0x06b6d4, text: '#cffafe', value: 440,  emissive: 0x0e7490, num: 16 },
    'num32': { label: '32',  sub: '2⁵',     color: 0x22c55e, text: '#dcfce7', value: 880,  emissive: 0x15803d, num: 32 },
    'num64': { label: '64',  sub: '2⁶',     color: 0xef4444, text: '#fee2e2', value: 1750, emissive: 0xb91c1c, num: 64 },
    'byte':  { label: '255', sub: '0xFF',   color: 0xfde047, text: '#422006', value: 3200, emissive: 0xeab308, num: 255 },
    'kb':    { label: '1KB', sub: '1024',   color: 0x38bdf8, text: '#082f49', value: 8500, emissive: 0x0284c7, num: 1024 },
  };

  function bitVal(kind) { return BIT_DEF[kind].num & 1; }
  function isShiftable(kind) {
    return kind === 'num2' || kind === 'num4' || kind === 'num8' || kind === 'num16' || kind === 'num32';
  }
  function isByteInput(kind) {
    return kind === 'num4' || kind === 'num8' || kind === 'num16' || kind === 'num32' || kind === 'num64';
  }

  /* =========================================================================
     4 CONNECTED ISLANDS (2x2 Layout Connected by Buildable 3D Bridges!)
     ========================================================================= */
  const ISLAND_W = 22;
  const ISLAND_D = 20;
  const ISLANDS = [
    {
      id: 0, badge: 'LVL 1', name: 'BIT SHED', cx: 0, cz: 0, mult: 1.0,
      floorHex: '#25354c', gridHex: 'rgba(148, 163, 184, 0.16)', rimHex: 0x38bdf8,
      desc: 'Starter island: raw 0 & 1 bits, NOT/AND/XOR gates, and Shipper Bot.',
      unlocked: true,
    },
    {
      id: 1, badge: 'LVL 2', name: 'BINARY MILL', cx: 28, cz: 0, mult: 1.5,
      floorHex: '#352740', gridHex: 'rgba(251, 146, 60, 0.16)', rimHex: 0xf97316,
      desc: 'Cross Bridge 1: Binary Adder (1+1=2), Left Shifter (<< 1), and Feeder Bot.',
      unlocked: false,
    },
    {
      id: 2, badge: 'LVL 3', name: 'BYTE MEGACORP', cx: 28, cz: -26, mult: 2.25,
      floorHex: '#19353a', gridHex: 'rgba(56, 189, 248, 0.18)', rimHex: 0x22d3ee,
      desc: 'Cross Bridge 2: 4 & 8 spawners, Turbo Shifter up to 64, and 0xFF Byte Packer.',
      unlocked: false,
    },
    {
      id: 3, badge: 'LVL 4', name: 'QUANTUM CORE', cx: 0, cz: -26, mult: 4.0,
      floorHex: '#2d1d46', gridHex: 'rgba(250, 204, 21, 0.18)', rimHex: 0xfacc15,
      desc: 'Cross Bridge 3: 16 & 32 spawners, 1KB Server Forge, and Overclock ×2.',
      unlocked: false,
    },
  ];

  const LOGIC_RULES = [
    { id: 'NOT_0',   gate: 'NOT (!A)',        expr: '!0 = 1' },
    { id: 'NOT_1',   gate: 'NOT (!A)',        expr: '!1 = 0' },
    { id: 'AND_00',  gate: 'AND (A&B)',       expr: '0 & 0 = 0' },
    { id: 'AND_01',  gate: 'AND (A&B)',       expr: '0 & 1 = 0' },
    { id: 'AND_11',  gate: 'AND (A&B)',       expr: '1 & 1 = 1' },
    { id: 'XOR_01',  gate: 'XOR (A^B)',       expr: '0 ^ 1 = 1' },
    { id: 'XOR_11',  gate: 'XOR (A^B)',       expr: '1 ^ 1 = 0' },
    { id: 'ADD_11',  gate: 'BINARY NUMBERS',  expr: '1 + 1 = 2 (10₂)' },
    { id: 'SHL_2',   gate: 'BINARY NUMBERS',  expr: '2 << 1 = 4 (100₂)' },
    { id: 'SHL_4',   gate: 'BINARY NUMBERS',  expr: '4 << 1 = 8 (1000₂)' },
    { id: 'SHL_8',   gate: 'BINARY NUMBERS',  expr: '8 << 1 = 16 (10000₂)' },
    { id: 'SHL_16',  gate: 'BINARY NUMBERS',  expr: '16 << 1 = 32 (2⁵)' },
    { id: 'BYTE_FF', gate: 'BINARY NUMBERS',  expr: 'BYTE CRATE = 255 (0xFF)' },
    { id: 'KB_1024', gate: 'BINARY NUMBERS',  expr: 'KILOBYTE = 1024 (2¹⁰)' },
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
  scene.fog = new THREE.Fog(0x0f1a2b, 48, 96);

  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 160);
  const camOffset = new THREE.Vector3(17, 19.5, 17);
  camera.position.copy(camOffset);
  camera.lookAt(0, 0, 0);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / Math.max(h, 1);
    const frustumSize = w < 600 ? 22.5 : 19;
    camera.left = (-frustumSize * aspect) / 2;
    camera.right = (frustumSize * aspect) / 2;
    camera.top = frustumSize / 2;
    camera.bottom = -frustumSize / 2;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x1e293b, 0.85));
  const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.95);
  dirLight.position.set(22, 36, 18);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  const sd = 26;
  dirLight.shadow.camera.left = -sd;
  dirLight.shadow.camera.right = sd;
  dirLight.shadow.camera.top = sd;
  dirLight.shadow.camera.bottom = -sd;
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 90;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);
  scene.add(dirLight.target);

  // Subtle glowing water plane beneath the islands so gaps look like real chasms
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.MeshStandardMaterial({ color: 0x0b1628, roughness: 0.45, metalness: 0.25 })
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(14, -1.65, -13);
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
    g.strokeStyle = 'rgba(255,255,255,0.48)';
    g.lineWidth = 10;
    g.strokeRect(8, 8, 112, 112);
    g.fillStyle = def.text;
    const fontSize = def.label.length >= 3 ? 44 : def.label.length === 2 ? 54 : 64;
    g.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(def.label, 64, 55);
    g.fillStyle = (kind === 'byte' || kind === 'kb') ? 'rgba(15,23,42,0.82)' : 'rgba(255,255,255,0.84)';
    g.font = '800 20px ui-monospace, monospace';
    g.fillText(def.sub, 64, 102);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: (kind === 'byte' || kind === 'kb') ? 0.16 : 0.34,
      metalness: (kind === 'byte' || kind === 'kb') ? 0.45 : 0.1,
      emissive: new THREE.Color(def.emissive),
      emissiveIntensity: (kind === 'byte' || kind === 'kb') ? 0.32 : 0.18,
    });
    bitTextureCache[kind] = mat;
    return mat;
  }

  function makeFloorTexture(bgHex, gridStroke) {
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
    tex.repeat.set(14, 14);
    return tex;
  }

  const bitGeo = new THREE.BoxGeometry(0.66, 0.46, 0.66);
  const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.22, metalness: 0.55 });
  function createBitMesh(kind) {
    const m = new THREE.Mesh(bitGeo, getBitMaterials(kind));
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /* =========================================================================
     BUILD THE 4 ISLANDS + 3 BUILDABLE BRIDGES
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
      new THREE.BoxGeometry(ISLAND_W, 1.4, ISLAND_D),
      new THREE.MeshStandardMaterial({ map: makeFloorTexture(isl.floorHex, isl.gridHex), roughness: 0.85 })
    );
    deck.position.y = -0.7;
    deck.receiveShadow = true;
    g.add(deck);

    // Glowing colored edge trim
    const trimMat = new THREE.MeshStandardMaterial({ color: isl.rimHex, emissive: isl.rimHex, emissiveIntensity: 0.25, roughness: 0.45 });
    [
      [ISLAND_W + 0.3, 0.24, 0.24, 0, 0.08, -ISLAND_D / 2],
      [ISLAND_W + 0.3, 0.24, 0.24, 0, 0.08,  ISLAND_D / 2],
      [0.24, 0.24, ISLAND_D + 0.3, -ISLAND_W / 2, 0.08, 0],
      [0.24, 0.24, ISLAND_D + 0.3,  ISLAND_W / 2, 0.08, 0],
    ].forEach(([w, h, d, x, y, z]) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
      bar.position.set(x, y, z);
      g.add(bar);
    });

    scene.add(g);
    isl.group = g;
    if (isl.unlocked) {
      addWalkRect(isl.cx - ISLAND_W / 2 + 0.65, isl.cx + ISLAND_W / 2 - 0.65, isl.cz - ISLAND_D / 2 + 0.65, isl.cz + ISLAND_D / 2 - 0.65);
    }
  });

  // Animated 3D Plank Bridge Builder
  const bridges = [];
  function createBridgeObject(cfg) {
    // cfg: { x1, z1, x2, z2, colorHex }
    const g = new THREE.Group();
    const dx = cfg.x2 - cfg.x1;
    const dz = cfg.z2 - cfg.z1;
    const len = Math.hypot(dx, dz);
    const planks = [];
    const numPlanks = 7;
    const isHoriz = Math.abs(dx) > Math.abs(dz);
    const plankW = isHoriz ? (len / numPlanks) * 0.86 : 3.6;
    const plankD = isHoriz ? 3.6 : (len / numPlanks) * 0.86;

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

      // Glowing side rails on each plank
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(isHoriz ? plankW : 0.16, 0.34, isHoriz ? 0.16 : plankD), railMat);
      const r2 = r1.clone();
      if (isHoriz) { r1.position.set(0, 0.24, -1.72); r2.position.set(0, 0.24, 1.72); }
      else { r1.position.set(-1.72, 0.24, 0); r2.position.set(1.72, 0.24, 0); }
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
        ? { minX: Math.min(cfg.x1, cfg.x2) - 1.2, maxX: Math.max(cfg.x1, cfg.x2) + 1.2, minZ: cfg.z1 - 1.55, maxZ: cfg.z1 + 1.55 }
        : { minX: cfg.x1 - 1.55, maxX: cfg.x1 + 1.55, minZ: Math.min(cfg.z1, cfg.z2) - 1.2, maxZ: Math.max(cfg.z1, cfg.z2) + 1.2 },
    };
    bridges.push(bObj);
    return bObj;
  }

  const bridge1to2 = createBridgeObject({ x1: 11, z1: 0, x2: 17, z2: 0, colorHex: 0xf97316 });
  const bridge2to3 = createBridgeObject({ x1: 28, z1: -10, x2: 28, z2: -16, colorHex: 0x22d3ee });
  const bridge3to4 = createBridgeObject({ x1: 17, z1: -26, x2: 11, z2: -26, colorHex: 0xfacc15 });

  function openBridgeAndIsland(bridgeObj, islandId) {
    bridgeObj.open = true;
    bridgeObj.opening = true;
    bridgeObj.elapsed = 0;
    addWalkRect(bridgeObj.walkRect.minX, bridgeObj.walkRect.maxX, bridgeObj.walkRect.minZ, bridgeObj.walkRect.maxZ);

    const isl = ISLANDS[islandId];
    if (!isl.unlocked) {
      isl.unlocked = true;
      addWalkRect(isl.cx - ISLAND_W / 2 + 0.65, isl.cx + ISLAND_W / 2 - 0.65, isl.cz - ISLAND_D / 2 + 0.65, isl.cz + ISLAND_D / 2 - 0.65);
    }
    state.maxUnlockedIsland = Math.max(state.maxUnlockedIsland, islandId);
    sfxBridgeOpen();
  }

  /* =========================================================================
     ARTICULATED ROBOT BUILDER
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

  function animateRobot(char, isMoving, walkCycle, dt) {
    char.blinkTimer -= dt;
    if (char.blinkTimer <= 0) char.blinkTimer = 2.4 + Math.random() * 2.6;
    const blinking = char.blinkTimer < 0.11;
    char.eyeL.scale.y = blinking ? 0.18 : 1;
    char.eyeR.scale.y = blinking ? 0.18 : 1;

    if (isMoving) {
      const s = Math.sin(walkCycle);
      char.legL.rotation.x = s * 0.78;
      char.legR.rotation.x = -s * 0.78;
      char.armL.rotation.x = -s * 0.65;
      char.armR.rotation.x = s * 0.65;
      char.torsoGroup.position.y = 0.78 + Math.abs(s) * 0.11;
      char.torsoGroup.rotation.x = 0.12;
      char.torsoGroup.rotation.z = s * 0.06;
    } else {
      char.legL.rotation.x *= 0.8;
      char.legR.rotation.x *= 0.8;
      char.armL.rotation.x *= 0.8;
      char.armR.rotation.x *= 0.8;
      char.torsoGroup.position.y += (0.78 + Math.sin(performance.now() * 0.004) * 0.03 - char.torsoGroup.position.y) * 0.18;
      char.torsoGroup.rotation.x *= 0.85;
      char.torsoGroup.rotation.z *= 0.85;
    }
  }

  /* =========================================================================
     HELPERS: PADS, LABELS, MACHINES, FLYING ITEMS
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
    floatingTexts.push({ el, pos: worldPos.clone(), t: 0, dur: 1.18 });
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

  function launchFlyItem(mesh, startPos, targetPos, duration, arcHeight, onDone) {
    scene.add(mesh);
    flyItems.push({ mesh, start: startPos.clone(), end: targetPos.clone(), t: 0, dur: duration, arc: arcHeight, onDone });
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

  function createShipDockModel(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.32, 2.5),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45 })
    );
    deck.position.y = 0.16; deck.receiveShadow = true; deck.castShadow = true;
    g.add(deck);
    const archL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.9, 0.28), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32 }));
    archL.position.set(-1.4, 1.1, -0.95); archL.castShadow = true;
    const archR = archL.clone(); archR.position.x = 1.4;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.32, 0.4), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.28 }));
    bar.position.set(0, 2.05, -0.95); bar.castShadow = true;
    g.add(archL, archR, bar);
    scene.add(g);
    return g;
  }

  /* =========================================================================
     GLOBAL STATE + WORLD ENTITIES (ALL 4 ISLANDS LIVE SIMULTANEOUSLY!)
     ========================================================================= */
  const state = {
    curIslandId: 0,
    maxUnlockedIsland: 0,
    overclockMult: 1.0,
    cash: 15,
    totalEarned: 0,
    capacity: 6,
    speed: 8.0,
    upgradeLv: 1,
    spawnerLv: 1,
    hasMoved: false,
    discovered: new Set(),
    botMode: 'auto',
    comboCount: 0,
    comboTimer: 0,
  };

  function currentIsland() { return ISLANDS[state.curIslandId]; }
  function globalMult() { return ISLANDS[state.maxUnlockedIsland].mult * state.overclockMult; }

  const player = {
    char: createRobot({ bodyColor: 0x3b82f6, trimColor: 0x1d4ed8, eyeColor: 0x38bdf8, antennaColor: 0xfacc15, scale: 1.05 }),
    pos: new THREE.Vector3(-2.4, 0, 3.6),
    rotY: 0, walkCycle: 0, stack: [],
    pickupCooldown: 0, dropCooldown: 0, drainCooldown: 0,
  };
  player.char.root.position.copy(player.pos);

  const spawners = [];
  const shipDocks = [];
  const machines = [];
  const unlockPads = [];
  const bots = [];

  function addSpawner(islandId, ox, oz, kind) {
    const isl = ISLANDS[islandId];
    const x = isl.cx + ox, z = isl.cz + oz;
    const sp = {
      islandId, kind,
      pos: new THREE.Vector3(x, 0, z),
      trayPos: new THREE.Vector3(x + 1.1, 0.35, z),
      items: [], maxItems: 6, timer: 0, baseInterval: 0.92,
    };
    spawners.push(sp);
    createSpawnerModel(x, z, kind);
    createFloorPad(x + 1.1, z, 1.45, 0x1e293b, BIT_DEF[kind].color);
    createWorldLabel(new THREE.Vector3(x, 1.7, z), `SPAWN ${BIT_DEF[kind].label}`, `${BIT_DEF[kind].sub} · $${BIT_DEF[kind].value}`);

    for (let k = 0; k < 2; k++) {
      const mesh = createBitMesh(kind);
      mesh.position.set(sp.trayPos.x + ((k % 2) - 0.5) * 0.72, 0.34 + Math.floor(k / 2) * 0.48, sp.trayPos.z);
      scene.add(mesh);
      sp.items.push({ kind, mesh, ready: true });
    }
  }

  function addShipDock(islandId, ox, oz) {
    const isl = ISLANDS[islandId];
    const x = isl.cx + ox, z = isl.cz + oz;
    shipDocks.push({ islandId, pos: new THREE.Vector3(x, 0, z), dropPos: new THREE.Vector3(x, 0, z - 0.7) });
    createShipDockModel(x, z);
    createFloorPad(x, z - 0.7, 1.85, 0x0f766e, 0x34d399);
    createWorldLabel(new THREE.Vector3(x, 2.45, z - 0.95), 'SHIP & SELL', 'Drop anything for $');
  }

  function addPad(cfg) {
    const pad = {
      id: cfg.id,
      islandId: cfg.islandId,
      title: cfg.title,
      pos: new THREE.Vector3(cfg.x, 0, cfg.z),
      radius: cfg.radius || 1.5,
      cost: cfg.cost,
      paid: 0,
      done: false,
      repeatable: !!cfg.repeatable,
      visible: !!cfg.visible,
      onUnlock: cfg.onUnlock,
    };
    pad.floor = createFloorPad(cfg.x, cfg.z, pad.radius, cfg.isBridge ? 0x064e3b : 0x0f172a, cfg.isBridge ? 0x34d399 : 0xfacc15);
    pad.ring = createProgressRing(cfg.x, cfg.z, pad.radius, cfg.isBridge ? 0x34d399 : 0xfacc15);
    pad.label = createWorldLabel(new THREE.Vector3(cfg.x, 0.9, cfg.z), cfg.title, `$${cfg.cost.toLocaleString()}`, cfg.isBridge ? 'portal' : 'locked');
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
    const isDual = cfg.type === 'and' || cfg.type === 'xor' || cfg.type === 'adder' || cfg.type === 'byte' || cfg.type === 'kb';
    const m = {
      id: cfg.id,
      islandId: cfg.islandId,
      type: cfg.type,
      unlocked: false,
      pos: new THREE.Vector3(x, 0, z),
      inPos: isDual ? null : new THREE.Vector3(x - 1.7, 0, z),
      inAPos: isDual ? new THREE.Vector3(x - 1.35, 0, z + 1.85) : null,
      inBPos: isDual ? new THREE.Vector3(x + 1.35, 0, z + 1.85) : null,
      outPos: isDual ? new THREE.Vector3(x + 2.55, 0, z) : new THREE.Vector3(x + 1.7, 0, z),
      inQueue: [],
      slotA: null, slotB: null,
      outItems: [], maxOut: 6, procTimer: 0,
      model: createGateMachineModel(x, z, cfg.mainColor, cfg.accentColor, isDual),
      label: createWorldLabel(new THREE.Vector3(x, 2.5, z), cfg.title, cfg.sub),
      labelA: isDual ? createWorldLabel(new THREE.Vector3(x - 1.35, 0.9, z + 1.85), cfg.inALbl || 'IN A', 'Empty') : null,
      labelB: isDual ? createWorldLabel(new THREE.Vector3(x + 1.35, 0.9, z + 1.85), cfg.inBLbl || 'IN B', 'Empty') : null,
    };
    m.label.visible = false;
    if (m.labelA) m.labelA.visible = false;
    if (m.labelB) m.labelB.visible = false;
    machines.push(m);

    addPad({
      id: cfg.id, islandId: cfg.islandId, title: cfg.padTitle, x, z, radius: isDual ? 1.65 : 1.5,
      cost: cfg.cost, visible: cfg.visible,
      onUnlock: () => {
        m.unlocked = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        if (isDual) {
          createFloorPad(m.inAPos.x, m.inAPos.z, 1.0, 0x1e293b, cfg.accentColor);
          createFloorPad(m.inBPos.x, m.inBPos.z, 1.0, 0x1e293b, cfg.accentColor);
          createFloorPad(m.outPos.x, m.outPos.z, 1.15, 0x0f172a, cfg.accentColor);
          m.labelA.visible = m.labelB.visible = true;
        } else {
          createFloorPad(m.inPos.x, m.inPos.z, 1.05, 0x1e293b, cfg.accentColor);
          createFloorPad(m.outPos.x, m.outPos.z, 1.1, 0x0f172a, cfg.accentColor);
        }
        m.label.visible = true;
        if (cfg.reveal) cfg.reveal.forEach(showPadById);
        spawnFloatText(new THREE.Vector3(x, 2.4, z), `${cfg.title} READY!`, '#34d399');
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
      pos: new THREE.Vector3(x, 0, z), rotY: 0, walkCycle: 0, stack: [], capacity: cfg.cap || 5, speed: cfg.speed || 6.8, cooldown: 0,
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
     POPULATE ALL 4 ISLANDS & 3 BRIDGE PADS
     ========================================================================= */
  // --- ISLAND 1: BIT SHED (0, 0) ---
  addSpawner(0, -7.2, 3.8, '0');
  addSpawner(0, -7.2, -2.2, '1');
  addShipDock(0, -0.4, 7.6);
  addMachine({ id: 'not1', islandId: 0, type: 'not', ox: -0.4, oz: 1.6, cost: 15, visible: true, mainColor: 0x0d9488, accentColor: 0x2dd4bf, title: 'NOT GATE (!A)', sub: 'Flips 0↔1 · $8', padTitle: 'UNLOCK NOT GATE', reveal: ['and1', 'bot1'] });
  addMachine({ id: 'and1', islandId: 0, type: 'and', ox: -0.4, oz: -4.8, cost: 45, visible: false, mainColor: 0xd97706, accentColor: 0xfacc15, title: 'AND PRESS (A&B)', sub: '1+1 → $22 Gold', padTitle: 'UNLOCK AND PRESS', reveal: ['xor1'] });
  addMachine({ id: 'xor1', islandId: 0, type: 'xor', ox: 5.4, oz: -4.8, cost: 95, visible: false, mainColor: 0x7e22ce, accentColor: 0xc084fc, title: 'XOR FORGE (A^B)', sub: '1+0 → $34 Neon', padTitle: 'UNLOCK XOR FORGE' });
  addBotHire({ id: 'bot1', islandId: 0, role: 'ship', ox: 5.2, oz: 5.8, cost: 75, visible: false, title: 'HIRE SHIPPER BOT', bodyColor: 0x10b981, trimColor: 0x047857, eyeColor: 0xa7f3d0, antColor: 0xfacc15 });

  // Repeatable Player Upgrades on Island 1
  addPad({
    id: 'upgrade', islandId: 0, title: 'SPEED & STACK +', x: -7.2, z: 7.6, radius: 1.4, cost: 35, visible: true, repeatable: true,
    onUnlock: () => {
      const p = unlockPads.find((u) => u.id === 'upgrade');
      state.upgradeLv += 1; state.capacity += 4; state.speed += 0.7;
      spawnFloatText(new THREE.Vector3(p.pos.x, 2.0, p.pos.z), `CARRY ${state.capacity} · FASTER!`, '#38bdf8');
      if (state.upgradeLv >= 7) { p.done = true; setPadVisibility(p, false); }
      else { p.done = false; p.paid = 0; p.cost = Math.round(p.cost * 1.9); p.ring.setProgress(0); p.label.sNode.textContent = `$${p.cost.toLocaleString()}`; }
      updateHUD();
    },
  });
  addPad({
    id: 'spawnerUp', islandId: 0, title: 'TURBO SPAWNERS', x: -7.2, z: -7.2, radius: 1.35, cost: 60, visible: true, repeatable: true,
    onUnlock: () => {
      const p = unlockPads.find((u) => u.id === 'spawnerUp');
      state.spawnerLv += 1;
      spawners.forEach((sp) => { sp.maxItems = Math.min(12, sp.maxItems + 2); sp.baseInterval = Math.max(0.26, sp.baseInterval * 0.75); });
      spawnFloatText(new THREE.Vector3(p.pos.x, 2.0, p.pos.z), `ALL SPAWNERS LV ${state.spawnerLv}!`, '#facc15');
      if (state.spawnerLv >= 5) { p.done = true; setPadVisibility(p, false); }
      else { p.done = false; p.paid = 0; p.cost = Math.round(p.cost * 2.0); p.ring.setProgress(0); p.label.sNode.textContent = `$${p.cost.toLocaleString()}`; }
    },
  });

  // BRIDGE 1 -> 2 PAD (East edge of Island 1)
  addPad({
    id: 'bridge12', islandId: 0, title: 'BRIDGE TO LVL 2 →', x: 9.0, z: 0, radius: 1.65, cost: 160, visible: true, isBridge: true,
    onUnlock: () => {
      openBridgeAndIsland(bridge1to2, 1);
      spawnFloatText(new THREE.Vector3(14, 2.6, 0), 'BRIDGE 1 OPEN! WALK ACROSS!', '#fb923c');
      updateHUD(); updateGoal();
    },
  });

  // --- ISLAND 2: BINARY MILL (28, 0) ---
  addSpawner(1, -6.4, 4.4, '1');
  addSpawner(1, -6.4, -4.4, '1');
  addShipDock(1, 0, 7.6);
  addMachine({ id: 'adder2', islandId: 1, type: 'adder', ox: -0.6, oz: 0.6, cost: 120, visible: true, mainColor: 0xea580c, accentColor: 0xfb923c, title: 'BINARY ADDER (+)', sub: '1 + 1 → 2 (10₂)', padTitle: 'UNLOCK ADDER', inALbl: 'ADD A', inBLbl: 'ADD B', reveal: ['shift2', 'bot2'] });
  addMachine({ id: 'shift2', islandId: 1, type: 'shift', ox: 5.8, oz: -3.2, cost: 260, visible: false, mainColor: 0xdb2777, accentColor: 0xf472b6, title: 'BIT SHIFTER (<< 1)', sub: '2→4→8→16!', padTitle: 'UNLOCK SHIFTER' });
  addBotHire({ id: 'bot2', islandId: 1, role: 'feed', ox: 5.8, oz: 5.8, cost: 220, visible: false, title: 'HIRE FEEDER BOT', bodyColor: 0xf97316, trimColor: 0xc2410c, eyeColor: 0xfef08a, antColor: 0x38bdf8 });

  // BRIDGE 2 -> 3 PAD (North edge of Island 2)
  addPad({
    id: 'bridge23', islandId: 1, title: 'BRIDGE TO LVL 3 ↑', x: 28, z: -8.0, radius: 1.65, cost: 850, visible: true, isBridge: true,
    onUnlock: () => {
      openBridgeAndIsland(bridge2to3, 2);
      spawnFloatText(new THREE.Vector3(28, 2.6, -13), 'BRIDGE 2 OPEN! BYTE MEGACORP!', '#22d3ee');
      updateHUD(); updateGoal();
    },
  });

  // --- ISLAND 3: BYTE MEGACORP (28, -26) ---
  addSpawner(2, 6.4, 4.2, 'num4');
  addSpawner(2, 6.4, -3.4, 'num8');
  addShipDock(2, 0.4, 7.2);
  addMachine({ id: 'shift3', islandId: 2, type: 'shift', ox: 0.4, oz: 0.2, cost: 500, visible: true, mainColor: 0xdb2777, accentColor: 0xf472b6, title: 'TURBO SHIFTER (<< 1)', sub: '4→8→16→32→64', padTitle: 'UNLOCK SHIFTER', reveal: ['byte3', 'bot3'] });
  addMachine({ id: 'byte3', islandId: 2, type: 'byte', ox: 0.4, oz: -6.0, cost: 1100, visible: false, mainColor: 0xca8a04, accentColor: 0xfde047, title: 'BYTE PACKER (0xFF)', sub: '2× Nums → $3,200', padTitle: 'UNLOCK BYTE PACKER', inALbl: 'HI A', inBLbl: 'HI B' });
  addBotHire({ id: 'bot3', islandId: 2, role: 'shift', ox: -6.2, oz: 5.8, cost: 900, visible: false, title: 'HIRE SHIFTER BOT', bodyColor: 0xa855f7, trimColor: 0x6b21a8, eyeColor: 0xf0abfc, antColor: 0xfde047, cap: 6, speed: 7.4 });

  // BRIDGE 3 -> 4 PAD (West edge of Island 3)
  addPad({
    id: 'bridge34', islandId: 2, title: '← BRIDGE TO LVL 4', x: 19.0, z: -26, radius: 1.65, cost: 4200, visible: true, isBridge: true,
    onUnlock: () => {
      openBridgeAndIsland(bridge3to4, 3);
      spawnFloatText(new THREE.Vector3(14, 2.6, -26), 'BRIDGE 3 OPEN! QUANTUM CORE!', '#fde047');
      updateHUD(); updateGoal();
    },
  });

  // --- ISLAND 4: QUANTUM CORE (0, -26) ---
  addSpawner(3, -6.8, 3.8, 'num16');
  addSpawner(3, -6.8, -3.2, 'num32');
  addShipDock(3, -0.4, 7.2);
  addMachine({ id: 'byte4', islandId: 3, type: 'byte', ox: -0.4, oz: 0.4, cost: 2800, visible: true, mainColor: 0xca8a04, accentColor: 0xfde047, title: 'QUANTUM BYTE PACKER', sub: '16/32 → 0xFF Byte', padTitle: 'UNLOCK PACKER', inALbl: 'HI A', inBLbl: 'HI B', reveal: ['kb4', 'overclock'] });
  addMachine({ id: 'kb4', islandId: 3, type: 'kb', ox: -0.4, oz: -6.2, cost: 6500, visible: false, mainColor: 0x0284c7, accentColor: 0x38bdf8, title: '1KB SERVER FORGE', sub: '2× Bytes → $8,500!', padTitle: 'UNLOCK 1KB FORGE', inALbl: 'BYTE A', inBLbl: 'BYTE B' });
  addPad({
    id: 'overclock', islandId: 3, title: 'OVERCLOCK ×2 ★', x: 6.4, z: -6.2, radius: 1.65, cost: 15000, visible: false, repeatable: true, isBridge: true,
    onUnlock: () => {
      const p = unlockPads.find((u) => u.id === 'overclock');
      state.overclockMult *= 2;
      sfxBridgeOpen();
      spawnFloatText(new THREE.Vector3(p.pos.x, 2.8, p.pos.z), `GLOBAL OVERCLOCK ×${state.overclockMult}!`, '#34d399');
      p.done = false; p.paid = 0; p.cost = Math.round(p.cost * 2.5);
      p.ring.setProgress(0); p.label.sNode.textContent = `$${p.cost.toLocaleString()}`;
      updateHUD();
    },
  });

  /* =========================================================================
     HUD, GOALS & MODALS (Zero innerHTML)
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

  function addCash(rawAmount, worldPos) {
    state.comboCount = Math.min(10, state.comboCount + 1);
    state.comboTimer = 2.1;
    const comboMult = 1 + (state.comboCount >= 3 ? (state.comboCount - 2) * 0.1 : 0);
    const earned = Math.max(1, Math.round(rawAmount * globalMult() * comboMult));
    state.cash += earned;
    state.totalEarned += earned;
    sfxCoin(state.comboCount);
    spawnFloatText(worldPos, `+$${earned.toLocaleString()}`, comboMult > 1.2 ? '#fb923c' : '#fde047');
    updateHUD();
  }

  function updateHUD() {
    cashEl.textContent = Math.floor(state.cash).toLocaleString();
    stackEl.textContent = `${player.stack.length} / ${state.capacity}`;
    logCountEl.textContent = `${state.discovered.size}/${LOGIC_RULES.length}`;

    const isl = currentIsland();
    stageBadgeEl.textContent = isl.badge;
    stageNameEl.textContent = isl.name;
    const m = globalMult();
    multValEl.textContent = `×${m % 1 === 0 ? m.toFixed(1) : m.toFixed(2)}`;

    const nextBridge = unlockPads.find((p) => (p.id === 'bridge12' || p.id === 'bridge23' || p.id === 'bridge34') && !p.done);
    if (nextBridge) {
      const pct = Math.min(100, Math.max((nextBridge.paid / nextBridge.cost) * 100, (state.cash / nextBridge.cost) * 100));
      xpBarFillEl.style.width = `${pct.toFixed(1)}%`;
    } else {
      xpBarFillEl.style.width = '100%';
    }

    if (state.comboCount >= 3 && state.comboTimer > 0) {
      const cm = (1 + (state.comboCount - 2) * 0.1).toFixed(1);
      comboPillEl.textContent = `FEVER ×${cm}`;
      comboPillEl.classList.add('active');
    } else {
      comboPillEl.classList.remove('active');
    }
  }

  function updateGoal() {
    if (!machines.find((m) => m.id === 'not1').unlocked) {
      goalTextEl.textContent = 'Ship 0s/1s at green dock, then unlock NOT Gate ($15)';
    } else if (!ISLANDS[1].unlocked) {
      goalTextEl.textContent = 'Unlock AND/Bot & fund the East Bridge ($160) to walk to LVL 2!';
    } else if (!ISLANDS[2].unlocked) {
      goalTextEl.textContent = 'Walk east to LVL 2! Build Adder + Shifter & open North Bridge ($850)';
    } else if (!ISLANDS[3].unlocked) {
      goalTextEl.textContent = 'Walk north to LVL 3! Forge Bytes & open West Bridge ($4,200)';
    } else {
      goalTextEl.textContent = 'All 4 islands bridged! Forge 1KB Cubes & hit Overclock ×2!';
    }
  }

  function recordRule(ruleId, worldPos, labelText, color) {
    const isNew = !state.discovered.has(ruleId);
    state.discovered.add(ruleId);
    spawnFloatText(worldPos, isNew ? `NEW! ${labelText}` : labelText, color);
    updateHUD();
  }

  function renderLogicModal() {
    const grid = document.getElementById('gate-grid');
    grid.replaceChildren();
    ['NOT (!A)', 'AND (A&B)', 'XOR (A^B)', 'BINARY NUMBERS'].forEach((gName) => {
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
      h3.textContent = `${isl.badge} · ${isl.name} (×${isl.mult})`;
      const p = document.createElement('p');
      p.textContent = isl.desc;
      info.appendChild(h3); info.appendChild(p);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stage-btn';
      btn.textContent = isCur ? 'Here' : isl.unlocked ? 'Open' : 'Build Bridge';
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
  window.addEventListener('keydown', (e) => { keys[e.code] = true; ensureAudio(); });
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
     STACK, TRAY & INTERACTION LOGIC
     ========================================================================= */
  function getStackSlotWorld(actor, idx) {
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

  function pushOutputTray(arr, kind, originPos, trayPos) {
    const mesh = createBitMesh(kind);
    const idx = arr.length;
    const target = new THREE.Vector3(trayPos.x + ((idx % 2) - 0.5) * 0.72, 0.34 + Math.floor(idx / 2) * 0.48, trayPos.z);
    const entry = { kind, mesh, ready: false };
    arr.push(entry);
    launchFlyItem(mesh, originPos, target, 0.25, 1.65, () => { mesh.position.copy(target); entry.ready = true; });
  }

  function takeOutputTray(arr, actor) {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i].ready) {
        const entry = arr.splice(i, 1)[0];
        const from = entry.mesh.position.clone();
        scene.remove(entry.mesh);
        addToStack(actor, entry.kind, from);
        return true;
      }
    }
    return false;
  }

  function dist2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  function machineInputFilter(type) {
    if (type === 'not') return (it) => it.kind === '0' || it.kind === '1';
    if (type === 'and' || type === 'xor' || type === 'adder') return (it) => BIT_DEF[it.kind].num <= 1;
    if (type === 'shift') return (it) => isShiftable(it.kind);
    if (type === 'byte') return (it) => isByteInput(it.kind);
    if (type === 'kb') return (it) => it.kind === 'byte';
    return () => true;
  }

  function handleInteractions(actor, isPlayer, dt) {
    const cap = isPlayer ? state.capacity : actor.capacity;
    if (isPlayer) {
      actor.pickupCooldown = Math.max(0, actor.pickupCooldown - dt);
      actor.dropCooldown = Math.max(0, actor.dropCooldown - dt);
      actor.drainCooldown = Math.max(0, actor.drainCooldown - dt);
    } else {
      actor.cooldown = Math.max(0, actor.cooldown - dt);
    }
    const canPick = isPlayer ? actor.pickupCooldown <= 0 : actor.cooldown <= 0;
    const canDrop = isPlayer ? actor.dropCooldown <= 0 : actor.cooldown <= 0;

    // 1. Spawners
    if (canPick && actor.stack.length < cap) {
      for (const sp of spawners) {
        if (!ISLANDS[sp.islandId].unlocked) continue;
        if (dist2D(actor.pos, { x: sp.pos.x + 1.1, z: sp.pos.z }) < 1.65 && sp.items.length > 0) {
          if (takeOutputTray(sp.items, actor)) {
            if (isPlayer) actor.pickupCooldown = 0.11; else actor.cooldown = 0.16;
            break;
          }
        }
      }
    }

    // 2. Ship Docks
    if (canDrop && actor.stack.length > 0) {
      for (const dock of shipDocks) {
        if (!ISLANDS[dock.islandId].unlocked) continue;
        if (dist2D(actor.pos, dock.dropPos) < 2.15) {
          const popped = popFromStack(actor);
          if (popped) {
            const val = BIT_DEF[popped.kind].value;
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(dock.pos.x, 0.7, dock.pos.z), 0.21, 1.7, () => {
              scene.remove(fly);
              addCash(val, new THREE.Vector3(dock.pos.x, 1.9, dock.pos.z));
            });
            if (isPlayer) actor.dropCooldown = 0.1; else actor.cooldown = 0.14;
            break;
          }
        }
      }
    }

    // 3. Machines
    for (const m of machines) {
      if (!m.unlocked) continue;
      const filterFn = machineInputFilter(m.type);
      if (m.inPos) {
        if (canDrop && actor.stack.length > 0 && m.inQueue.length < 4 && dist2D(actor.pos, m.inPos) < 1.35) {
          const popped = popFromStack(actor, filterFn);
          if (popped) {
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.pos.x, 1.1, m.pos.z), 0.2, 1.4, () => { scene.remove(fly); m.inQueue.push(popped.kind); });
            if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.15; } else actor.cooldown = 0.2;
          }
        }
      } else {
        if (canDrop && actor.stack.length > 0) {
          if (m.slotA === null && dist2D(actor.pos, m.inAPos) < 1.25) {
            const popped = popFromStack(actor, filterFn);
            if (popped) {
              m.slotA = popped.kind; m.labelA.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`;
              const fly = createBitMesh(popped.kind);
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.inAPos.x, 0.8, m.inAPos.z), 0.19, 1.2, () => scene.remove(fly));
              if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.2; } else actor.cooldown = 0.22;
            }
          } else if (m.slotB === null && dist2D(actor.pos, m.inBPos) < 1.25) {
            const popped = popFromStack(actor, filterFn);
            if (popped) {
              m.slotB = popped.kind; m.labelB.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`;
              const fly = createBitMesh(popped.kind);
              launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.inBPos.x, 0.8, m.inBPos.z), 0.19, 1.2, () => scene.remove(fly));
              if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.2; } else actor.cooldown = 0.22;
            }
          }
        }
      }
      if (canPick && actor.stack.length < cap && m.outItems.length > 0 && dist2D(actor.pos, m.outPos) < 1.45) {
        if (takeOutputTray(m.outItems, actor)) {
          if (isPlayer) actor.pickupCooldown = 0.12; else actor.cooldown = 0.18;
        }
      }
    }

    // 4. Unlock & Bridge Pads (Player only)
    if (isPlayer && actor.drainCooldown <= 0 && state.cash >= 1) {
      for (const pad of unlockPads) {
        if (!pad.visible || pad.done || !ISLANDS[pad.islandId].unlocked) continue;
        if (dist2D(actor.pos, pad.pos) < pad.radius + 0.35) {
          const remaining = pad.cost - pad.paid;
          const chunk = Math.min(remaining, Math.max(1, Math.ceil(pad.cost / 16)), Math.floor(state.cash));
          if (chunk > 0) {
            state.cash -= chunk;
            pad.paid += chunk;
            pad.ring.setProgress(pad.paid / pad.cost);
            pad.label.sNode.textContent = `$${Math.max(0, pad.cost - pad.paid).toLocaleString()}`;
            actor.drainCooldown = 0.055;
            sfxCoin(2);
            updateHUD();

            const coin = new THREE.Mesh(coinGeo, coinMat);
            launchFlyItem(coin, new THREE.Vector3(actor.pos.x, 1.2, actor.pos.z), new THREE.Vector3(pad.pos.x, 0.2, pad.pos.z), 0.18, 1.35, () => scene.remove(coin));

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
     ISLAND-LOCAL ROBOT AI (Each hired bot keeps its own island humming!)
     ========================================================================= */
  function pickBotTarget(b) {
    const mode = state.botMode === 'auto' ? b.role : state.botMode;
    const dock = shipDocks.find((d) => d.islandId === b.islandId);
    const localMachines = machines.filter((m) => m.islandId === b.islandId && m.unlocked);
    const localSpawners = spawners.filter((s) => s.islandId === b.islandId);

    if (mode === 'ship') {
      if (b.stack.length >= b.capacity) return dock.dropPos;
      for (let i = localMachines.length - 1; i >= 0; i--) {
        if (localMachines[i].outItems.some((o) => o.ready)) return localMachines[i].outPos;
      }
      if (b.stack.length > 0) return dock.dropPos;
      return new THREE.Vector3(localSpawners[localSpawners.length - 1].pos.x + 1.1, 0, localSpawners[localSpawners.length - 1].pos.z);
    }

    if (mode === 'feed') {
      for (const m of localMachines) {
        const f = machineInputFilter(m.type);
        if (b.stack.some(f)) {
          if (m.inPos && m.inQueue.length < 3) return m.inPos;
          if (!m.inPos && m.slotA === null) return m.inAPos;
          if (!m.inPos && m.slotB === null) return m.inBPos;
        }
      }
      if (b.stack.length >= b.capacity) return dock.dropPos;
      return new THREE.Vector3(localSpawners[0].pos.x + 1.1, 0, localSpawners[0].pos.z);
    }

    // 'shift' role
    const packer = localMachines.find((m) => m.type === 'byte');
    const shifter = localMachines.find((m) => m.type === 'shift');
    if (packer && b.stack.some((s) => isByteInput(s.kind)) && (packer.slotA === null || packer.slotB === null)) {
      return packer.slotA === null ? packer.inAPos : packer.inBPos;
    }
    if (shifter && b.stack.some((s) => isShiftable(s.kind)) && shifter.inQueue.length < 3) {
      return shifter.inPos;
    }
    if (b.stack.length >= b.capacity) return dock.dropPos;
    if (packer && packer.outItems.some((o) => o.ready)) return packer.outPos;
    if (shifter && shifter.outItems.some((o) => o.ready)) return shifter.outPos;
    if (b.stack.length > 0) return dock.dropPos;
    return new THREE.Vector3(localSpawners[0].pos.x + 1.1, 0, localSpawners[0].pos.z);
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
     MACHINES & BRIDGE PLANK ANIMATION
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
          if (LOGIC_RULES.some((r) => r.id === rk)) recordRule(rk, new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} & ${b} = ${res}`, res ? '#fde047' : '#94a3b8');
          else spawnFloatText(new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} & ${b} = ${res}`, '#94a3b8');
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
          recordRule(a !== b ? 'XOR_01' : 'XOR_11', new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} ^ ${b} = ${res}`, res ? '#e9d5ff' : '#94a3b8');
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
      } else if (m.type === 'shift' && m.inQueue.length > 0 && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 10) * 0.25;
        if (m.procTimer >= 0.48) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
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
      } else if (m.type === 'byte' && m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 8) * 0.3;
        if (m.procTimer >= 0.6) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          pushOutputTray(m.outItems, 'byte', new THREE.Vector3(m.pos.x, 1.5, m.pos.z), m.outPos);
          sfxUnlock();
          recordRule('BYTE_FF', new THREE.Vector3(m.pos.x, 2.7, m.pos.z), 'BYTE CRATE 0xFF!', '#fde047');
        }
      } else if (m.type === 'kb' && m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.82 - Math.sin(m.procTimer * 8) * 0.3;
        if (m.procTimer >= 0.65) {
          m.procTimer = 0; m.model.piston.position.y = 1.82;
          m.slotA = m.slotB = null; m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          pushOutputTray(m.outItems, 'kb', new THREE.Vector3(m.pos.x, 1.5, m.pos.z), m.outPos);
          sfxBridgeOpen();
          recordRule('KB_1024', new THREE.Vector3(m.pos.x, 2.7, m.pos.z), '1KB SERVER CUBE ($8,500)!', '#38bdf8');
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

    // Player movement constrained to unlocked islands + open bridges
    let ix = joy.dx, iy = joy.dy;
    if (keys.KeyW || keys.ArrowUp) iy -= 1;
    if (keys.KeyS || keys.ArrowDown) iy += 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;

    const mag = Math.hypot(ix, iy);
    const moving = mag > 0.05;
    if (moving) {
      if (!state.hasMoved) { state.hasMoved = true; hintPillEl.classList.add('hidden'); }
      const nx = ix / Math.max(1, mag), ny = iy / Math.max(1, mag);
      const wx = (nx + ny) * 0.7071, wz = (ny - nx) * 0.7071;
      const tryX = player.pos.x + wx * state.speed * dt;
      const tryZ = player.pos.z + wz * state.speed * dt;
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
      player.rotY += diff * Math.min(1, dt * 15);
      player.walkCycle += dt * 14;
    }

    // Detect which island player is currently standing on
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
    }

    player.char.root.position.copy(player.pos);
    player.char.root.rotation.y = player.rotY;
    animateRobot(player.char, moving, player.walkCycle, dt);

    // Smooth follow camera + shadow light follows player across all 4 islands
    const desiredCamX = player.pos.x + camOffset.x;
    const desiredCamZ = player.pos.z + camOffset.z;
    camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, dt * 6.0);
    camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, dt * 6.0);
    camera.lookAt(camera.position.x - camOffset.x, 0, camera.position.z - camOffset.z);

    dirLight.position.set(player.pos.x + 16, 32, player.pos.z + 14);
    dirLight.target.position.set(player.pos.x, 0, player.pos.z);

    handleInteractions(player, true, dt);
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
      f.mesh.rotation.y += dt * 7;
      if (p >= 1) { flyItems.splice(i, 1); if (f.onDone) f.onDone(); }
    }

    renderer.render(scene, camera);

    // Cull off-screen labels so far islands don't clutter the edges
    const vw = window.innerWidth, vh = window.innerHeight;
    for (const lbl of worldLabels) {
      if (!lbl.visible) { lbl.el.style.display = 'none'; continue; }
      const sc = projectToScreen(lbl.pos);
      if (sc.x < -80 || sc.x > vw + 80 || sc.y < -60 || sc.y > vh + 60) {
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

  updateHUD();
  updateGoal();
  if (animId) cancelAnimationFrame(animId);
  lastTime = performance.now();
  animId = requestAnimationFrame(tick);
})();
