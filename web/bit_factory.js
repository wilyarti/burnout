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
  function sfxStageUp() {
    [440, 554.37, 659.25, 880, 1108.73, 1318.5].forEach((f, i) => setTimeout(() => playTone(f, 0.22, 'triangle', 0.14), i * 65));
  }

  /* =========================================================================
     BINARY NUMBER & LOGIC CHIP TIERS (0/1 -> 2 -> 4 -> 8 -> 16 -> 32 -> 64 -> 255 -> 1KB)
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
     4 PLAYABLE FACTORY LEVELS (Distinct Floors, Spawners, Machines & Goals!)
     ========================================================================= */
  const STAGES = [
    {
      id: 0,
      badge: 'LVL 1',
      name: 'BIT SHED',
      desc: 'Master raw 0 & 1 bits with NOT, AND, XOR gates and your first Shipper Bot.',
      bgHex: 0x162033,
      floorHex: '#243247',
      gridHex: 'rgba(148, 163, 184, 0.14)',
      spawnerKinds: ['0', '1'],
      portalCost: 180,
      mult: 1.0,
      startCash: 15,
      machines: ['notGate', 'andGate', 'xorGate', 'botShip'],
    },
    {
      id: 1,
      badge: 'LVL 2',
      name: 'BINARY MILL',
      desc: 'Combine 1 + 1 into 2 (10₂), then Left-Shift (<< 1) to double 2 → 4 → 8 → 16!',
      bgHex: 0x1f1926,
      floorHex: '#33283d',
      gridHex: 'rgba(251, 146, 60, 0.14)',
      spawnerKinds: ['1', '1'],
      portalCost: 1200,
      mult: 1.5,
      startCash: 60,
      machines: ['adder', 'shifter', 'botShip', 'botFeed', 'ifBelt'],
    },
    {
      id: 2,
      badge: 'LVL 3',
      name: 'BYTE MEGACORP',
      desc: 'Start with 4s & 8s! Shift up to 64, pack 0xFF Byte Crates, and run a 3-robot floor.',
      bgHex: 0x102124,
      floorHex: '#1b3438',
      gridHex: 'rgba(56, 189, 248, 0.16)',
      spawnerKinds: ['num4', 'num8'],
      portalCost: 9000,
      mult: 2.25,
      startCash: 280,
      machines: ['shifter', 'bytePacker', 'botShip', 'botFeed', 'botShift'],
    },
    {
      id: 3,
      badge: 'LVL 4',
      name: 'QUANTUM CORE',
      desc: 'Endgame turbo floor! Start with 16s & 32s, forge 1KB Server Cubes, and overclock infinitely.',
      bgHex: 0x1e162e,
      floorHex: '#2b1e44',
      gridHex: 'rgba(250, 204, 21, 0.16)',
      spawnerKinds: ['num16', 'num32'],
      portalCost: 45000,
      mult: 4.0,
      startCash: 1200,
      machines: ['shifter', 'bytePacker', 'kbForge', 'botShip', 'botFeed', 'botShift'],
    },
  ];

  /* =========================================================================
     CODEX RULES (14 REAL LOGIC & BINARY ARITHMETIC DISCOVERIES)
     ========================================================================= */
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
     THREE.JS SCENE & CAMERA
     ========================================================================= */
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 140);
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

  scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x334155, 0.84));
  const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.96);
  dirLight.position.set(16, 30, 14);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  const sd = 22;
  dirLight.shadow.camera.left = -sd;
  dirLight.shadow.camera.right = sd;
  dirLight.shadow.camera.top = sd;
  dirLight.shadow.camera.bottom = -sd;
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 75;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);

  /* =========================================================================
     TEXTURES & SHARED GEOMETRY
     ========================================================================= */
  const bitTextureCache = {};
  function getBitMaterials(kind) {
    if (bitTextureCache[kind]) return bitTextureCache[kind];
    const def = BIT_DEF[kind];
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const hex = '#' + def.color.toString(16).padStart(6, '0');
    g.fillStyle = hex;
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
    tex.repeat.set(18, 18);
    return tex;
  }

  const BOUNDS = 12.2;
  const floorMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(27, 1.4, 27), floorMat);
  floor.position.y = -0.7;
  floor.receiveShadow = true;
  scene.add(floor);

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 });
  [
    [27.5, 0.4, 0.4, 0, 0.14, -13.5],
    [27.5, 0.4, 0.4, 0, 0.14,  13.5],
    [0.4, 0.4, 27.5, -13.5, 0.14, 0],
    [0.4, 0.4, 27.5,  13.5, 0.14, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rimMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
  });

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
    earL.rotation.z = Math.PI / 2;
    earL.position.set(-0.5, 0, 0);
    const earR = earL.clone();
    earR.position.x = 0.5;
    headGroup.add(earL, earR);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.34, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.6 })
    );
    visor.position.set(0, 0.01, 0.34);
    headGroup.add(visor);

    const eyeGeo = new THREE.BoxGeometry(0.14, 0.14, 0.05);
    const eyeMat = new THREE.MeshStandardMaterial({ color: eyeColor, emissive: eyeColor, emissiveIntensity: 1.0 });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.16, 0.02, 0.46);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.16, 0.02, 0.46);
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

    const armL = new THREE.Group();
    armL.position.set(-0.52, 0.16, 0);
    const aLM = new THREE.Mesh(armGeo, armMat); aLM.position.y = -0.18; aLM.castShadow = true;
    const hL = new THREE.Mesh(handGeo, handMat); hL.position.y = -0.44;
    armL.add(aLM, hL);

    const armR = new THREE.Group();
    armR.position.set(0.52, 0.16, 0);
    const aRM = new THREE.Mesh(armGeo, armMat); aRM.position.y = -0.18; aRM.castShadow = true;
    const hR = new THREE.Mesh(handGeo, handMat); hR.position.y = -0.44;
    armR.add(aRM, hR);
    torsoGroup.add(armL, armR);

    const legGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.36, 10);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
    const footGeo = new THREE.BoxGeometry(0.24, 0.14, 0.34);
    const footMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.35 });

    const legL = new THREE.Group();
    legL.position.set(-0.21, 0.38, 0);
    const lM = new THREE.Mesh(legGeo, legMat); lM.position.y = -0.16;
    const fL = new THREE.Mesh(footGeo, footMat); fL.position.set(0, -0.32, 0.05); fL.castShadow = true;
    legL.add(lM, fL);

    const legR = new THREE.Group();
    legR.position.set(0.21, 0.38, 0);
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
     DYNAMIC STAGE CONTAINER (Clears cleanly when switching Levels 1..4!)
     ========================================================================= */
  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  const floatLayer = document.getElementById('float-layer');
  let worldLabels = [];
  let floatingTexts = [];
  let flyItems = [];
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
    const tNode = document.createElement('span');
    tNode.textContent = title;
    const sNode = document.createElement('span');
    sNode.className = 'sub';
    sNode.textContent = sub;
    el.appendChild(tNode);
    el.appendChild(sNode);
    floatLayer.appendChild(el);
    const obj = { el, tNode, sNode, pos: pos.clone(), visible: true };
    worldLabels.push(obj);
    return obj;
  }

  function launchFlyItem(mesh, startPos, targetPos, duration, arcHeight, onDone) {
    stageGroup.add(mesh);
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
    stageGroup.add(g);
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
    const fillMat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide });
    const fill = new THREE.Mesh(new THREE.RingGeometry(radius - 0.2, radius - 0.02, 32, 1, 0, 0.01), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.01;
    g.add(fill);
    stageGroup.add(g);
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
      new THREE.BoxGeometry(2.1, 0.45, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 })
    );
    pedestal.position.y = 0.225;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    g.add(pedestal);
    const emitter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.78, 1.05, 16),
      new THREE.MeshStandardMaterial({ color: def.color, emissive: def.emissive, emissiveIntensity: 0.28, roughness: 0.28 })
    );
    emitter.position.set(-0.55, 0.85, -0.55);
    emitter.castShadow = true;
    g.add(emitter);
    stageGroup.add(g);
    return g;
  }

  function createGateMachineModel(x, z, mainColor, accentColor, isDual) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(isDual ? 3.2 : 2.3, 1.35, 2.2),
      new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.34 })
    );
    chassis.position.y = 0.68;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(isDual ? 2.5 : 1.7, 0.35, 1.6),
      new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.34, roughness: 0.25 })
    );
    cap.position.y = 1.5;
    cap.castShadow = true;
    g.add(cap);
    const piston = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.7, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 })
    );
    piston.position.y = 1.85;
    piston.castShadow = true;
    g.add(piston);
    g.scale.setScalar(0.001);
    g.visible = false;
    stageGroup.add(g);
    return { group: g, piston, popTime: 0 };
  }

  function createShipDockModel(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.32, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45 })
    );
    deck.position.y = 0.16;
    deck.receiveShadow = true;
    deck.castShadow = true;
    g.add(deck);
    const archL = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 2.0, 0.3),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32 })
    );
    archL.position.set(-1.5, 1.15, -1.0);
    archL.castShadow = true;
    const archR = archL.clone();
    archR.position.x = 1.5;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(3.32, 0.34, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.28, roughness: 0.28 })
    );
    bar.position.set(0, 2.15, -1.0);
    bar.castShadow = true;
    g.add(archL, archR, bar);
    stageGroup.add(g);
    return g;
  }

  /* =========================================================================
     GLOBAL PERSISTENT STATE + PER-STAGE RUNTIME OBJECTS
     ========================================================================= */
  const state = {
    stageIdx: 0,
    maxUnlockedStage: 0,
    prestigeMult: 1.0,
    cash: 15,
    stageEarned: 0,
    capacity: 6,
    speed: 7.8,
    upgradeLv: 1,
    spawnerLv: 1,
    hasMoved: false,
    discovered: new Set(),
    botMode: 'auto',
    comboCount: 0,
    comboTimer: 0,
    unlocks: {},
  };

  function currentStage() { return STAGES[state.stageIdx]; }
  function totalMult() { return currentStage().mult * state.prestigeMult; }

  const player = {
    char: createRobot({ bodyColor: 0x3b82f6, trimColor: 0x1d4ed8, eyeColor: 0x38bdf8, antennaColor: 0xfacc15, scale: 1.05 }),
    pos: new THREE.Vector3(-2.8, 0, 4.4),
    rotY: 0, walkCycle: 0, stack: [],
    pickupCooldown: 0, dropCooldown: 0, drainCooldown: 0,
  };

  const bots = [
    { id: 'botShip',  role: 'ship',  active: false, char: createRobot({ bodyColor: 0x10b981, trimColor: 0x047857, eyeColor: 0xa7f3d0, antennaColor: 0xfacc15, scale: 0.88, hat: true }), pos: new THREE.Vector3(5.6, 0, 6.0),  rotY: 0, walkCycle: 0, stack: [], capacity: 5, speed: 6.6, cooldown: 0 },
    { id: 'botFeed',  role: 'feed',  active: false, char: createRobot({ bodyColor: 0xf97316, trimColor: 0xc2410c, eyeColor: 0xfef08a, antennaColor: 0x38bdf8, scale: 0.88, hat: true }), pos: new THREE.Vector3(-6.4, 0, -5.2), rotY: 0, walkCycle: 0, stack: [], capacity: 5, speed: 7.0, cooldown: 0 },
    { id: 'botShift', role: 'shift', active: false, char: createRobot({ bodyColor: 0xa855f7, trimColor: 0x6b21a8, eyeColor: 0xf0abfc, antennaColor: 0xfde047, scale: 0.92, hat: true }), pos: new THREE.Vector3(7.6, 0, -1.2),  rotY: 0, walkCycle: 0, stack: [], capacity: 6, speed: 7.6, cooldown: 0 },
  ];

  // Runtime stage collections (rebuilt per level)
  let spawners = [];
  let shipDock = null;
  let machines = {};
  let unlockPads = [];
  let portalPad = null;

  function clearActorStack(actor) {
    actor.stack.forEach((it) => scene.remove(it.mesh));
    actor.stack = [];
  }

  function loadStage(idx) {
    state.stageIdx = idx;
    const st = currentStage();

    // Clear old stage meshes & labels
    while (stageGroup.children.length > 0) stageGroup.remove(stageGroup.children[0]);
    worldLabels.forEach((l) => l.el.remove());
    floatingTexts.forEach((f) => f.el.remove());
    worldLabels = [];
    floatingTexts = [];
    flyItems = [];
    spawners = [];
    machines = {};
    unlockPads = [];
    portalPad = null;

    // Reset actors & stage economy
    clearActorStack(player);
    player.pos.set(-2.6, 0, 4.4);
    player.rotY = 0;
    bots.forEach((b) => {
      clearActorStack(b);
      b.active = false;
      b.char.root.visible = false;
    });

    state.cash = st.startCash;
    state.stageEarned = 0;
    state.upgradeLv = 1;
    state.spawnerLv = 1;
    state.capacity = 6 + idx * 2;
    state.speed = 7.8 + idx * 0.4;
    state.unlocks = {};
    state.comboCount = 0;
    state.comboTimer = 0;
    document.getElementById('bot-bar').classList.remove('visible');
    document.getElementById('bot-count').textContent = '0';

    // Theme the floor & background for this level
    renderer.setClearColor(st.bgHex);
    scene.fog = new THREE.Fog(st.bgHex, 42, 78);
    if (floorMat.map) floorMat.map.dispose();
    floorMat.map = makeFloorTexture(st.floorHex, st.gridHex);
    floorMat.needsUpdate = true;

    // Spawners
    const spCoords = [[-7.2, 4.4], [-7.2, -1.2]];
    st.spawnerKinds.forEach((kind, i) => {
      const [sx, sz] = spCoords[i];
      const sp = {
        kind,
        pos: new THREE.Vector3(sx, 0, sz),
        trayPos: new THREE.Vector3(sx + 1.1, 0.35, sz),
        items: [], maxItems: 6, timer: 0, baseInterval: 0.9,
      };
      spawners.push(sp);
      createSpawnerModel(sx, sz, kind);
      createFloorPad(sx + 1.1, sz, 1.5, 0x1e293b, BIT_DEF[kind].color);
      createWorldLabel(new THREE.Vector3(sx, 1.75, sz), `SPAWN ${BIT_DEF[kind].label}`, `${BIT_DEF[kind].sub} · $${BIT_DEF[kind].value}`);

      for (let k = 0; k < 3; k++) {
        const mesh = createBitMesh(kind);
        mesh.position.set(sp.trayPos.x + ((k % 2) - 0.5) * 0.72, 0.34 + Math.floor(k / 2) * 0.48, sp.trayPos.z);
        stageGroup.add(mesh);
        sp.items.push({ kind, mesh, ready: true });
      }
    });

    // Ship Dock
    shipDock = { pos: new THREE.Vector3(-0.2, 0, 8.6), radius: 2.2 };
    createShipDockModel(shipDock.pos.x, shipDock.pos.z);
    createFloorPad(shipDock.pos.x, shipDock.pos.z - 0.7, 1.95, 0x0f766e, 0x34d399);
    createWorldLabel(new THREE.Vector3(shipDock.pos.x, 2.55, shipDock.pos.z - 1.0), 'SHIP & SELL', 'Drop anything for $');

    // Stage-Specific Machines & Unlock Pads
    const mScale = st.mult;
    if (idx === 0) {
      // LEVEL 1: BIT SHED (NOT, AND, XOR, Shipper Bot)
      addNotMachine(-0.4, 2.0, 15, true);
      addAndMachine(-0.4, -3.6, 45, false);
      addXorMachine(6.2, 0.8, 95, false);
      addBotPad('botShip', 'HIRE SHIPPER BOT', 5.8, 6.2, 75, false);
    } else if (idx === 1) {
      // LEVEL 2: BINARY MILL (Adder 1+1=2, Shifter 2->4->8->16, Shipper + Feeder Bots)
      addAdderMachine(-0.4, 1.8, 55, true);
      addShifterMachine(5.8, -2.6, 150, false);
      addBotPad('botShip', 'HIRE SHIPPER BOT', 5.8, 6.0, 130, false);
      addBotPad('botFeed', 'HIRE FEEDER BOT', -6.8, -6.2, 240, false);
    } else if (idx === 2) {
      // LEVEL 3: BYTE MEGACORP (Shifter 4->8->16->32->64, Byte Packer 0xFF, 3 Bots)
      addShifterMachine(-0.4, 1.8, 220, true);
      addByteMachine(5.8, -3.2, 580, false);
      addBotPad('botShip', 'HIRE SHIPPER BOT', 5.8, 6.2, 420, false);
      addBotPad('botFeed', 'HIRE FEEDER BOT', -6.8, -6.2, 750, false);
      addBotPad('botShift', 'HIRE SHIFTER BOT', 8.2, 1.8, 1200, false);
    } else {
      // LEVEL 4: QUANTUM CORE (Shifter -> Byte Packer -> 1KB Server Forge, 3 Bots)
      addShifterMachine(-0.4, 2.0, 900, true);
      addByteMachine(-0.4, -4.4, 2400, false);
      addKbMachine(6.4, -2.2, 5500, false);
      addBotPad('botShip', 'HIRE SHIPPER BOT', 5.8, 6.2, 1800, false);
      addBotPad('botFeed', 'HIRE FEEDER BOT', -6.8, -6.2, 3200, false);
      addBotPad('botShift', 'HIRE SHIFTER BOT', 8.2, 2.6, 5200, false);
    }

    // Repeatable Upgrade Pads on every level
    addPad({
      id: 'upgrade', title: 'SPEED & STACK +', x: -7.2, z: 8.6, radius: 1.45,
      cost: Math.round(35 * mScale * (idx + 1)), visible: true, repeatable: true,
      onUnlock: () => applyUpgrade(),
    });
    addPad({
      id: 'spawnerUp', title: 'TURBO SPAWNERS', x: -10.2, z: 1.6, radius: 1.38,
      cost: Math.round(60 * mScale * (idx + 1)), visible: true, repeatable: true,
      onUnlock: () => applySpawnerUpgrade(),
    });

    // NEXT LEVEL PORTAL PAD (Unlocks next factory stage or Prestige Overclock!)
    const isLast = idx === STAGES.length - 1;
    portalPad = addPad({
      id: 'portal',
      title: isLast ? 'OVERCLOCK ×2 ★' : `GO TO LVL ${idx + 2} →`,
      x: 7.4, z: -8.2, radius: 1.85,
      cost: st.portalCost,
      visible: true,
      isPortal: true,
      onUnlock: () => {
        sfxStageUp();
        if (isLast) {
          state.prestigeMult *= 2;
          spawnFloatText(new THREE.Vector3(player.pos.x, 3.0, player.pos.z), `OVERCLOCK ×${state.prestigeMult}!`, '#34d399');
          loadStage(0);
        } else {
          state.maxUnlockedStage = Math.max(state.maxUnlockedStage, idx + 1);
          loadStage(idx + 1);
          spawnFloatText(new THREE.Vector3(player.pos.x, 3.0, player.pos.z), `WELCOME TO ${currentStage().name}!`, '#34d399');
        }
      },
    });

    updateHUD();
    updateGoal();
  }

  function addPad(cfg) {
    const pad = {
      id: cfg.id,
      title: cfg.title,
      pos: new THREE.Vector3(cfg.x, 0, cfg.z),
      radius: cfg.radius || 1.55,
      cost: cfg.cost,
      paid: 0,
      done: false,
      repeatable: !!cfg.repeatable,
      visible: !!cfg.visible,
      onUnlock: cfg.onUnlock,
    };
    pad.floor = createFloorPad(cfg.x, cfg.z, pad.radius, cfg.isPortal ? 0x064e3b : 0x0f172a, cfg.isPortal ? 0x34d399 : 0xfacc15);
    pad.ring = createProgressRing(cfg.x, cfg.z, pad.radius, cfg.isPortal ? 0x34d399 : 0xfacc15);
    pad.label = createWorldLabel(new THREE.Vector3(cfg.x, 0.9, cfg.z), cfg.title, `$${cfg.cost.toLocaleString()}`, cfg.isPortal ? 'portal' : 'locked');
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

  function addBotPad(botId, title, x, z, cost, visible) {
    addPad({
      id: botId, title, x, z, radius: 1.5, cost, visible,
      onUnlock: () => {
        state.unlocks[botId] = true;
        const b = bots.find((k) => k.id === botId);
        if (b) {
          b.active = true;
          b.pos.set(x, 0, z);
          b.char.root.position.copy(b.pos);
          b.char.root.visible = true;
          spawnFloatText(new THREE.Vector3(x, 2.2, z), `${title.replace('HIRE ', '')} ONLINE!`, '#7dd3fc');
        }
        document.getElementById('bot-count').textContent = String(bots.filter((k) => k.active).length);
        document.getElementById('bot-bar').classList.add('visible');
        updateGoal();
      },
    });
  }

  function addNotMachine(x, z, cost, visible) {
    const m = {
      pos: new THREE.Vector3(x, 0, z),
      inPos: new THREE.Vector3(x - 1.7, 0, z),
      outPos: new THREE.Vector3(x + 1.7, 0, z),
      inQueue: [], outItems: [], maxOut: 6, procTimer: 0,
      model: createGateMachineModel(x, z, 0x0d9488, 0x2dd4bf, false),
      label: createWorldLabel(new THREE.Vector3(x, 2.45, z), 'NOT GATE (!A)', 'Flips 0↔1 · $8'),
    };
    m.label.visible = false;
    machines.notGate = m;
    addPad({
      id: 'notGate', title: 'UNLOCK NOT GATE', x, z, cost, visible,
      onUnlock: () => {
        state.unlocks.notGate = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        createFloorPad(m.inPos.x, m.inPos.z, 1.1, 0x1e293b, 0x38bdf8);
        createFloorPad(m.outPos.x, m.outPos.z, 1.1, 0x064e3b, 0x10b981);
        m.label.visible = true;
        showPadById('andGate');
        showPadById('botShip');
        spawnFloatText(new THREE.Vector3(x, 2.3, z), 'NOT GATE READY!', '#34d399');
        updateGoal();
      },
    });
  }

  function addAndMachine(x, z, cost, visible) {
    const m = {
      pos: new THREE.Vector3(x, 0, z),
      inAPos: new THREE.Vector3(x - 1.4, 0, z + 1.9),
      inBPos: new THREE.Vector3(x + 1.4, 0, z + 1.9),
      outPos: new THREE.Vector3(x + 2.6, 0, z),
      slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
      model: createGateMachineModel(x, z, 0xd97706, 0xfacc15, true),
      label: createWorldLabel(new THREE.Vector3(x, 2.55, z), 'AND PRESS (A&B)', '1+1 → $22 Gold'),
      labelA: createWorldLabel(new THREE.Vector3(x - 1.4, 0.9, z + 1.9), 'IN A', 'Empty'),
      labelB: createWorldLabel(new THREE.Vector3(x + 1.4, 0.9, z + 1.9), 'IN B', 'Empty'),
    };
    m.label.visible = m.labelA.visible = m.labelB.visible = false;
    machines.andGate = m;
    addPad({
      id: 'andGate', title: 'UNLOCK AND PRESS', x, z, radius: 1.65, cost, visible,
      onUnlock: () => {
        state.unlocks.andGate = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        createFloorPad(m.inAPos.x, m.inAPos.z, 1.05, 0x1e293b, 0xf59e0b);
        createFloorPad(m.inBPos.x, m.inBPos.z, 1.05, 0x1e293b, 0xf59e0b);
        createFloorPad(m.outPos.x, m.outPos.z, 1.15, 0x713f12, 0xfacc15);
        m.label.visible = m.labelA.visible = m.labelB.visible = true;
        showPadById('xorGate');
        spawnFloatText(new THREE.Vector3(x, 2.3, z), 'AND PRESS READY!', '#fde047');
        updateGoal();
      },
    });
  }

  function addXorMachine(x, z, cost, visible) {
    const m = {
      pos: new THREE.Vector3(x, 0, z),
      inAPos: new THREE.Vector3(x - 1.3, 0, z + 1.9),
      inBPos: new THREE.Vector3(x + 1.3, 0, z + 1.9),
      outPos: new THREE.Vector3(x, 0, z - 2.3),
      slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
      model: createGateMachineModel(x, z, 0x7e22ce, 0xc084fc, true),
      label: createWorldLabel(new THREE.Vector3(x, 2.55, z), 'XOR FORGE (A^B)', '1+0 → $34 Neon'),
      labelA: createWorldLabel(new THREE.Vector3(x - 1.3, 0.9, z + 1.9), 'IN A', 'Empty'),
      labelB: createWorldLabel(new THREE.Vector3(x + 1.3, 0.9, z + 1.9), 'IN B', 'Empty'),
    };
    m.label.visible = m.labelA.visible = m.labelB.visible = false;
    machines.xorGate = m;
    addPad({
      id: 'xorGate', title: 'UNLOCK XOR FORGE', x, z, radius: 1.65, cost, visible,
      onUnlock: () => {
        state.unlocks.xorGate = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        createFloorPad(m.inAPos.x, m.inAPos.z, 1.05, 0x1e293b, 0xc084fc);
        createFloorPad(m.inBPos.x, m.inBPos.z, 1.05, 0x1e293b, 0xc084fc);
        createFloorPad(m.outPos.x, m.outPos.z, 1.15, 0x581c87, 0xd8b4fe);
        m.label.visible = m.labelA.visible = m.labelB.visible = true;
        spawnFloatText(new THREE.Vector3(x, 2.3, z), 'XOR FORGE READY!', '#e9d5ff');
        updateGoal();
      },
    });
  }

  function addAdderMachine(x, z, cost, visible) {
    const m = {
      pos: new THREE.Vector3(x, 0, z),
      inAPos: new THREE.Vector3(x - 1.4, 0, z + 1.9),
      inBPos: new THREE.Vector3(x + 1.4, 0, z + 1.9),
      outPos: new THREE.Vector3(x + 2.6, 0, z),
      slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
      model: createGateMachineModel(x, z, 0xea580c, 0xfb923c, true),
      label: createWorldLabel(new THREE.Vector3(x, 2.55, z), 'BINARY ADDER (+)', '1 + 1 → 2 (10₂)'),
      labelA: createWorldLabel(new THREE.Vector3(x - 1.4, 0.9, z + 1.9), 'ADD A', 'Empty'),
      labelB: createWorldLabel(new THREE.Vector3(x + 1.4, 0.9, z + 1.9), 'ADD B', 'Empty'),
    };
    m.label.visible = m.labelA.visible = m.labelB.visible = false;
    machines.adder = m;
    addPad({
      id: 'adder', title: 'UNLOCK BINARY ADDER', x, z, radius: 1.65, cost, visible,
      onUnlock: () => {
        state.unlocks.adder = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        createFloorPad(m.inAPos.x, m.inAPos.z, 1.05, 0x1e293b, 0xf97316);
        createFloorPad(m.inBPos.x, m.inBPos.z, 1.05, 0x1e293b, 0xf97316);
        createFloorPad(m.outPos.x, m.outPos.z, 1.15, 0x7c2d12, 0xfb923c);
        m.label.visible = m.labelA.visible = m.labelB.visible = true;
        showPadById('shifter');
        showPadById('botShip');
        showPadById('botFeed');
        spawnFloatText(new THREE.Vector3(x, 2.4, z), '1 + 1 = 2 (10₂) ADDER!', '#fb923c');
        updateGoal();
      },
    });
  }

  function addShifterMachine(x, z, cost, visible) {
    const m = {
      pos: new THREE.Vector3(x, 0, z),
      inPos: new THREE.Vector3(x - 1.8, 0, z),
      outPos: new THREE.Vector3(x + 1.8, 0, z),
      inQueue: [], outItems: [], maxOut: 6, procTimer: 0,
      model: createGateMachineModel(x, z, 0xdb2777, 0xf472b6, false),
      label: createWorldLabel(new THREE.Vector3(x, 2.55, z), 'BIT SHIFTER (<< 1)', 'Doubles 2→4→8→16→32→64'),
    };
    m.label.visible = false;
    machines.shifter = m;
    addPad({
      id: 'shifter', title: 'UNLOCK BIT SHIFTER', x, z, radius: 1.65, cost, visible,
      onUnlock: () => {
        state.unlocks.shifter = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        createFloorPad(m.inPos.x, m.inPos.z, 1.15, 0x1e293b, 0xec4899);
        createFloorPad(m.outPos.x, m.outPos.z, 1.15, 0x831843, 0xf472b6);
        m.label.visible = true;
        showPadById('bytePacker');
        showPadById('botShip');
        showPadById('botFeed');
        showPadById('botShift');
        spawnFloatText(new THREE.Vector3(x, 2.4, z), '<< 1 DOUBLER ONLINE!', '#f472b6');
        updateGoal();
      },
    });
  }

  function addByteMachine(x, z, cost, visible) {
    const m = {
      pos: new THREE.Vector3(x, 0, z),
      inAPos: new THREE.Vector3(x - 1.4, 0, z + 1.9),
      inBPos: new THREE.Vector3(x + 1.4, 0, z + 1.9),
      outPos: new THREE.Vector3(x + 2.6, 0, z),
      slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
      model: createGateMachineModel(x, z, 0xca8a04, 0xfde047, true),
      label: createWorldLabel(new THREE.Vector3(x, 2.6, z), 'BYTE PACKER (0xFF)', '2× Nums → $3,200 Byte'),
      labelA: createWorldLabel(new THREE.Vector3(x - 1.4, 0.9, z + 1.9), 'HI A', '4..64'),
      labelB: createWorldLabel(new THREE.Vector3(x + 1.4, 0.9, z + 1.9), 'HI B', '4..64'),
    };
    m.label.visible = m.labelA.visible = m.labelB.visible = false;
    machines.bytePacker = m;
    addPad({
      id: 'bytePacker', title: 'UNLOCK BYTE PACKER', x, z, radius: 1.7, cost, visible,
      onUnlock: () => {
        state.unlocks.bytePacker = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        createFloorPad(m.inAPos.x, m.inAPos.z, 1.1, 0x1e293b, 0xfde047);
        createFloorPad(m.inBPos.x, m.inBPos.z, 1.1, 0x1e293b, 0xfde047);
        createFloorPad(m.outPos.x, m.outPos.z, 1.2, 0x713f12, 0xfef08a);
        m.label.visible = m.labelA.visible = m.labelB.visible = true;
        showPadById('kbForge');
        spawnFloatText(new THREE.Vector3(x, 2.5, z), '0xFF BYTE PACKER!', '#fde047');
        updateGoal();
      },
    });
  }

  function addKbMachine(x, z, cost, visible) {
    const m = {
      pos: new THREE.Vector3(x, 0, z),
      inAPos: new THREE.Vector3(x - 1.4, 0, z + 1.9),
      inBPos: new THREE.Vector3(x + 1.4, 0, z + 1.9),
      outPos: new THREE.Vector3(x, 0, z - 2.3),
      slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
      model: createGateMachineModel(x, z, 0x0284c7, 0x38bdf8, true),
      label: createWorldLabel(new THREE.Vector3(x, 2.6, z), '1KB SERVER FORGE', '2× Bytes → $8,500 1KB!'),
      labelA: createWorldLabel(new THREE.Vector3(x - 1.4, 0.9, z + 1.9), 'BYTE A', '0xFF'),
      labelB: createWorldLabel(new THREE.Vector3(x + 1.4, 0.9, z + 1.9), 'BYTE B', '0xFF'),
    };
    m.label.visible = m.labelA.visible = m.labelB.visible = false;
    machines.kbForge = m;
    addPad({
      id: 'kbForge', title: 'UNLOCK 1KB FORGE', x, z, radius: 1.75, cost, visible,
      onUnlock: () => {
        state.unlocks.kbForge = true;
        m.model.group.visible = true; m.model.popTime = 0.001;
        createFloorPad(m.inAPos.x, m.inAPos.z, 1.1, 0x1e293b, 0x38bdf8);
        createFloorPad(m.inBPos.x, m.inBPos.z, 1.1, 0x1e293b, 0x38bdf8);
        createFloorPad(m.outPos.x, m.outPos.z, 1.2, 0x0c4a6e, 0x7dd3fc);
        m.label.visible = m.labelA.visible = m.labelB.visible = true;
        spawnFloatText(new THREE.Vector3(x, 2.6, z), '1KB SERVER FORGE!', '#38bdf8');
        updateGoal();
      },
    });
  }

  function applyUpgrade() {
    const pad = unlockPads.find((u) => u.id === 'upgrade');
    state.upgradeLv += 1;
    state.capacity += 4;
    state.speed += 0.7;
    spawnFloatText(new THREE.Vector3(pad.pos.x, 2.0, pad.pos.z), `CARRY ${state.capacity} · FASTER!`, '#38bdf8');
    if (state.upgradeLv >= 6) {
      pad.done = true; setPadVisibility(pad, false);
    } else {
      pad.done = false; pad.paid = 0; pad.cost = Math.round(pad.cost * 1.85);
      pad.ring.setProgress(0); pad.label.sNode.textContent = `$${pad.cost.toLocaleString()}`;
    }
    updateHUD();
  }

  function applySpawnerUpgrade() {
    const pad = unlockPads.find((u) => u.id === 'spawnerUp');
    state.spawnerLv += 1;
    spawners.forEach((sp) => {
      sp.maxItems = Math.min(12, sp.maxItems + 2);
      sp.baseInterval = Math.max(0.26, sp.baseInterval * 0.72);
    });
    spawnFloatText(new THREE.Vector3(pad.pos.x, 2.0, pad.pos.z), `SPAWNERS LV ${state.spawnerLv}!`, '#facc15');
    if (state.spawnerLv >= 5) {
      pad.done = true; setPadVisibility(pad, false);
    } else {
      pad.done = false; pad.paid = 0; pad.cost = Math.round(pad.cost * 1.9);
      pad.ring.setProgress(0); pad.label.sNode.textContent = `$${pad.cost.toLocaleString()}`;
    }
  }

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
    const earned = Math.max(1, Math.round(rawAmount * totalMult() * comboMult));
    state.cash += earned;
    state.stageEarned += earned;
    sfxCoin(state.comboCount);
    spawnFloatText(worldPos, `+$${earned.toLocaleString()}`, comboMult > 1.2 ? '#fb923c' : '#fde047');
    updateHUD();
  }

  function updateHUD() {
    cashEl.textContent = Math.floor(state.cash).toLocaleString();
    stackEl.textContent = `${player.stack.length} / ${state.capacity}`;
    logCountEl.textContent = `${state.discovered.size}/${LOGIC_RULES.length}`;

    const st = currentStage();
    stageBadgeEl.textContent = st.badge;
    stageNameEl.textContent = st.name;
    const m = totalMult();
    multValEl.textContent = `×${m % 1 === 0 ? m.toFixed(1) : m.toFixed(2)}`;

    const pct = portalPad ? Math.min(100, (portalPad.paid / portalPad.cost) * 100) : 0;
    const earnPct = Math.min(100, (state.stageEarned / (st.portalCost * 1.4)) * 100);
    xpBarFillEl.style.width = `${Math.max(pct, earnPct).toFixed(1)}%`;

    if (state.comboCount >= 3 && state.comboTimer > 0) {
      const cm = (1 + (state.comboCount - 2) * 0.1).toFixed(1);
      comboPillEl.textContent = `FEVER ×${cm}`;
      comboPillEl.classList.add('active');
    } else {
      comboPillEl.classList.remove('active');
    }
  }

  function updateGoal() {
    const idx = state.stageIdx;
    const st = currentStage();
    if (idx === 0) {
      if (!state.unlocks.notGate) goalTextEl.textContent = 'Ship 0s/1s at green dock, then unlock NOT Gate ($15)';
      else if (!state.unlocks.andGate) goalTextEl.textContent = 'Unlock AND Press ($45) or Shipper Bot ($75)';
      else goalTextEl.textContent = `Fund the green LVL 2 Portal ($${st.portalCost}) to enter Binary Mill!`;
    } else if (idx === 1) {
      if (!state.unlocks.adder) goalTextEl.textContent = 'Unlock Binary Adder ($55) to combine 1 + 1 = 2 (10₂)!';
      else if (!state.unlocks.shifter) goalTextEl.textContent = 'Unlock Bit Shifter << 1 ($150) to double 2 → 4 → 8 → 16!';
      else goalTextEl.textContent = `Fund the green LVL 3 Portal ($${st.portalCost.toLocaleString()}) for Byte Megacorp!`;
    } else if (idx === 2) {
      if (!state.unlocks.shifter) goalTextEl.textContent = 'Unlock Bit Shifter ($220) to double 4s & 8s up to 64!';
      else if (!state.unlocks.bytePacker) goalTextEl.textContent = 'Unlock Byte Packer ($580) to forge $3,200 0xFF Crates!';
      else goalTextEl.textContent = `Fund the green LVL 4 Portal ($${st.portalCost.toLocaleString()}) for Quantum Core!`;
    } else {
      if (!state.unlocks.kbForge) goalTextEl.textContent = 'Unlock 1KB Server Forge ($5,500) to pack Bytes into 1KB!';
      else goalTextEl.textContent = `Fund Overclock ×2 Portal ($${st.portalCost.toLocaleString()}) for permanent ×2 boost!`;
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
    const groups = ['NOT (!A)', 'AND (A&B)', 'XOR (A^B)', 'BINARY NUMBERS'];
    groups.forEach((gName) => {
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
    STAGES.forEach((st) => {
      const unlocked = st.id <= state.maxUnlockedStage;
      const isCur = st.id === state.stageIdx;
      const card = document.createElement('div');
      card.className = 'stage-card' + (isCur ? ' active' : '') + (!unlocked ? ' locked' : '');

      const info = document.createElement('div');
      info.className = 'stage-info';
      const h3 = document.createElement('h3');
      h3.textContent = `${st.badge} · ${st.name} (×${st.mult})`;
      const p = document.createElement('p');
      p.textContent = st.desc;
      info.appendChild(h3);
      info.appendChild(p);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stage-btn';
      if (isCur) {
        btn.textContent = 'Playing';
        btn.disabled = true;
      } else if (unlocked) {
        btn.textContent = 'Travel →';
        btn.addEventListener('click', () => {
          stageBackdrop.classList.remove('open');
          loadStage(st.id);
        });
      } else {
        btn.textContent = 'Locked';
        btn.disabled = true;
      }
      card.appendChild(info);
      card.appendChild(btn);
      list.appendChild(card);
    });
  }

  /* =========================================================================
     UI LISTENERS
     ========================================================================= */
  const modalBackdrop = document.getElementById('modal-backdrop');
  const stageBackdrop = document.getElementById('stage-backdrop');

  document.getElementById('btn-log').addEventListener('click', () => {
    ensureAudio(); renderLogicModal(); modalBackdrop.classList.add('open');
  });
  document.getElementById('btn-close-modal').addEventListener('click', () => modalBackdrop.classList.remove('open'));
  modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) modalBackdrop.classList.remove('open'); });

  document.getElementById('btn-stages').addEventListener('click', () => {
    ensureAudio(); renderStageModal(); stageBackdrop.classList.add('open');
  });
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

  /* =========================================================================
     INPUT: JOYSTICK + WASD
     ========================================================================= */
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
    const vx = e.clientX - joy.ox;
    const vy = e.clientY - joy.oy;
    const dist = Math.hypot(vx, vy);
    const clamped = Math.min(dist, joy.maxR);
    const ang = Math.atan2(vy, vx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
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
     STACK & TRAY HELPERS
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
      stageGroup.remove(flyMesh);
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
    launchFlyItem(mesh, originPos, target, 0.25, 1.65, () => {
      mesh.position.copy(target);
      entry.ready = true;
    });
  }

  function takeOutputTray(arr, actor) {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i].ready) {
        const entry = arr.splice(i, 1)[0];
        const from = entry.mesh.position.clone();
        stageGroup.remove(entry.mesh);
        addToStack(actor, entry.kind, from);
        return true;
      }
    }
    return false;
  }

  /* =========================================================================
     INTERACTIONS
     ========================================================================= */
  function dist2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  function tryDualMachine(m, actor, isPlayer, canDrop, canPick, cap, filterFn) {
    if (canDrop && actor.stack.length > 0) {
      if (m.slotA === null && dist2D(actor.pos, m.inAPos) < 1.3) {
        const popped = popFromStack(actor, filterFn);
        if (popped) {
          m.slotA = popped.kind;
          m.labelA.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`;
          const fly = createBitMesh(popped.kind);
          launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.inAPos.x, 0.8, m.inAPos.z), 0.19, 1.2, () => stageGroup.remove(fly));
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.2; } else actor.cooldown = 0.22;
          return true;
        }
      } else if (m.slotB === null && dist2D(actor.pos, m.inBPos) < 1.3) {
        const popped = popFromStack(actor, filterFn);
        if (popped) {
          m.slotB = popped.kind;
          m.labelB.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`;
          const fly = createBitMesh(popped.kind);
          launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.inBPos.x, 0.8, m.inBPos.z), 0.19, 1.2, () => stageGroup.remove(fly));
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.2; } else actor.cooldown = 0.22;
          return true;
        }
      }
    }
    if (canPick && actor.stack.length < cap && m.outItems.length > 0 && dist2D(actor.pos, m.outPos) < 1.5) {
      if (takeOutputTray(m.outItems, actor)) {
        if (isPlayer) actor.pickupCooldown = 0.12; else actor.cooldown = 0.18;
        return true;
      }
    }
    return false;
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

    if (canPick && actor.stack.length < cap) {
      for (const sp of spawners) {
        if (dist2D(actor.pos, { x: sp.pos.x + 1.1, z: sp.pos.z }) < 1.7 && sp.items.length > 0) {
          if (takeOutputTray(sp.items, actor)) {
            if (isPlayer) actor.pickupCooldown = 0.11; else actor.cooldown = 0.16;
            break;
          }
        }
      }
    }

    if (canDrop && actor.stack.length > 0 && dist2D(actor.pos, { x: shipDock.pos.x, z: shipDock.pos.z - 0.7 }) < 2.2) {
      const popped = popFromStack(actor);
      if (popped) {
        const val = BIT_DEF[popped.kind].value;
        const fly = createBitMesh(popped.kind);
        launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(shipDock.pos.x, 0.7, shipDock.pos.z), 0.21, 1.7, () => {
          stageGroup.remove(fly);
          addCash(val, new THREE.Vector3(shipDock.pos.x, 1.9, shipDock.pos.z));
        });
        if (isPlayer) actor.dropCooldown = 0.1; else actor.cooldown = 0.14;
      }
    }

    if (machines.notGate && state.unlocks.notGate) {
      const m = machines.notGate;
      if (canDrop && actor.stack.length > 0 && m.inQueue.length < 4 && dist2D(actor.pos, m.inPos) < 1.35) {
        const popped = popFromStack(actor, (it) => it.kind === '0' || it.kind === '1');
        if (popped) {
          const fly = createBitMesh(popped.kind);
          launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.pos.x, 1.1, m.pos.z), 0.2, 1.4, () => { stageGroup.remove(fly); m.inQueue.push(popped.kind); });
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.14; } else actor.cooldown = 0.2;
        }
      }
      if (canPick && actor.stack.length < cap && m.outItems.length > 0 && dist2D(actor.pos, m.outPos) < 1.35) {
        if (takeOutputTray(m.outItems, actor)) { if (isPlayer) actor.pickupCooldown = 0.12; else actor.cooldown = 0.18; }
      }
    }

    if (machines.andGate && state.unlocks.andGate) tryDualMachine(machines.andGate, actor, isPlayer, canDrop, canPick, cap, (it) => BIT_DEF[it.kind].num <= 1);
    if (machines.xorGate && state.unlocks.xorGate) tryDualMachine(machines.xorGate, actor, isPlayer, canDrop, canPick, cap, (it) => BIT_DEF[it.kind].num <= 1);
    if (machines.adder && state.unlocks.adder) tryDualMachine(machines.adder, actor, isPlayer, canDrop, canPick, cap, (it) => BIT_DEF[it.kind].num <= 1);

    if (machines.shifter && state.unlocks.shifter) {
      const m = machines.shifter;
      if (canDrop && actor.stack.length > 0 && m.inQueue.length < 4 && dist2D(actor.pos, m.inPos) < 1.4) {
        const popped = popFromStack(actor, (it) => isShiftable(it.kind));
        if (popped) {
          const fly = createBitMesh(popped.kind);
          launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(m.pos.x, 1.1, m.pos.z), 0.2, 1.4, () => { stageGroup.remove(fly); m.inQueue.push(popped.kind); });
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.16; } else actor.cooldown = 0.2;
        }
      }
      if (canPick && actor.stack.length < cap && m.outItems.length > 0 && dist2D(actor.pos, m.outPos) < 1.45) {
        if (takeOutputTray(m.outItems, actor)) { if (isPlayer) actor.pickupCooldown = 0.12; else actor.cooldown = 0.18; }
      }
    }

    if (machines.bytePacker && state.unlocks.bytePacker) tryDualMachine(machines.bytePacker, actor, isPlayer, canDrop, canPick, cap, (it) => isByteInput(it.kind));
    if (machines.kbForge && state.unlocks.kbForge) tryDualMachine(machines.kbForge, actor, isPlayer, canDrop, canPick, cap, (it) => it.kind === 'byte');

    // Unlock & Portal Pads (Player only)
    if (isPlayer && actor.drainCooldown <= 0 && state.cash >= 1) {
      for (const pad of unlockPads) {
        if (!pad.visible || pad.done) continue;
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
            launchFlyItem(coin, new THREE.Vector3(actor.pos.x, 1.2, actor.pos.z), new THREE.Vector3(pad.pos.x, 0.2, pad.pos.z), 0.18, 1.35, () => stageGroup.remove(coin));

            if (pad.paid >= pad.cost) {
              sfxUnlock();
              if (!pad.repeatable) { pad.done = true; setPadVisibility(pad, false); }
              pad.onUnlock();
              return;
            }
            break;
          }
        }
      }
    }
  }

  /* =========================================================================
     ROBOT AI
     ========================================================================= */
  function pickBotTarget(b) {
    const mode = state.botMode === 'auto' ? b.role : state.botMode;
    const dockTarget = new THREE.Vector3(shipDock.pos.x, 0, shipDock.pos.z - 0.7);

    if (mode === 'ship') {
      if (b.stack.length >= b.capacity) return dockTarget;
      for (const key of ['kbForge', 'bytePacker', 'shifter', 'adder', 'xorGate', 'andGate', 'notGate']) {
        if (machines[key] && state.unlocks[key] && machines[key].outItems.some((i) => i.ready)) return machines[key].outPos;
      }
      if (b.stack.length > 0) return dockTarget;
      return new THREE.Vector3(spawners[1].pos.x + 1.1, 0, spawners[1].pos.z);
    }

    if (mode === 'feed') {
      const hasRaw = b.stack.length > 0;
      if (hasRaw && machines.adder && state.unlocks.adder && (machines.adder.slotA === null || machines.adder.slotB === null)) {
        return machines.adder.slotA === null ? machines.adder.inAPos : machines.adder.inBPos;
      }
      if (hasRaw && machines.shifter && state.unlocks.shifter && b.stack.some((s) => isShiftable(s.kind))) {
        return machines.shifter.inPos;
      }
      if (hasRaw && machines.andGate && state.unlocks.andGate && (machines.andGate.slotA === null || machines.andGate.slotB === null)) {
        return machines.andGate.slotA === null ? machines.andGate.inAPos : machines.andGate.inBPos;
      }
      if (hasRaw && machines.notGate && state.unlocks.notGate && machines.notGate.inQueue.length < 3) {
        return machines.notGate.inPos;
      }
      if (b.stack.length >= b.capacity) return dockTarget;
      return new THREE.Vector3(spawners[0].pos.x + 1.1, 0, spawners[0].pos.z);
    }

    // Shifter / Byte / 1KB turbo bot
    if (b.stack.some((s) => s.kind === 'byte') && machines.kbForge && state.unlocks.kbForge && (machines.kbForge.slotA === null || machines.kbForge.slotB === null)) {
      return machines.kbForge.slotA === null ? machines.kbForge.inAPos : machines.kbForge.inBPos;
    }
    if (b.stack.some((s) => isByteInput(s.kind)) && machines.bytePacker && state.unlocks.bytePacker && (machines.bytePacker.slotA === null || machines.bytePacker.slotB === null)) {
      return machines.bytePacker.slotA === null ? machines.bytePacker.inAPos : machines.bytePacker.inBPos;
    }
    if (b.stack.some((s) => isShiftable(s.kind)) && machines.shifter && state.unlocks.shifter && machines.shifter.inQueue.length < 3) {
      return machines.shifter.inPos;
    }
    if (b.stack.length >= b.capacity) return dockTarget;
    if (machines.bytePacker && state.unlocks.bytePacker && machines.bytePacker.outItems.some((i) => i.ready)) return machines.bytePacker.outPos;
    if (machines.shifter && state.unlocks.shifter && machines.shifter.outItems.some((i) => i.ready)) return machines.shifter.outPos;
    if (b.stack.length > 0) return dockTarget;
    return new THREE.Vector3(spawners[1].pos.x + 1.1, 0, spawners[1].pos.z);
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
     MACHINE PROCESSING
     ========================================================================= */
  function animatePopIn(modelObj, dt) {
    if (modelObj.popTime > 0 && modelObj.popTime < 1) {
      modelObj.popTime = Math.min(1, modelObj.popTime + dt * 3.0);
      const t = modelObj.popTime;
      const s = t < 0.7 ? (t / 0.7) * 1.16 : 1.16 - ((t - 0.7) / 0.3) * 0.16;
      modelObj.group.scale.setScalar(s);
    }
  }

  function updateMachines(dt) {
    spawners.forEach((sp) => {
      if (sp.items.length < sp.maxItems) {
        sp.timer += dt;
        if (sp.timer >= sp.baseInterval) {
          sp.timer = 0;
          pushOutputTray(sp.items, sp.kind, new THREE.Vector3(sp.pos.x - 0.5, 1.3, sp.pos.z - 0.5), sp.trayPos);
        }
      }
    });

    if (machines.notGate && state.unlocks.notGate) {
      const m = machines.notGate;
      animatePopIn(m.model, dt);
      if (m.inQueue.length > 0 && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.85 - Math.sin(m.procTimer * 10) * 0.22;
        if (m.procTimer >= 0.45) {
          m.procTimer = 0; m.model.piston.position.y = 1.85;
          const b = bitVal(m.inQueue.shift());
          pushOutputTray(m.outItems, b === 0 ? 'not1' : 'not0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          sfxGateOk();
          recordRule(b === 0 ? 'NOT_0' : 'NOT_1', new THREE.Vector3(m.pos.x, 2.3, m.pos.z), `NOT ${b} → ${b ? 0 : 1}`, '#34d399');
        }
      }
    }

    if (machines.andGate && state.unlocks.andGate) {
      const m = machines.andGate;
      animatePopIn(m.model, dt);
      if (m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.85 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.85;
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = null; m.slotB = null;
          m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const res = a & b;
          pushOutputTray(m.outItems, res ? 'and1' : 'and0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (res) sfxGateOk(); else sfxGateZero();
          const rk = `AND_${a}${b}`;
          if (LOGIC_RULES.some((r) => r.id === rk)) recordRule(rk, new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} & ${b} = ${res}`, res ? '#fde047' : '#94a3b8');
          else spawnFloatText(new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} & ${b} = ${res}`, '#94a3b8');
        }
      }
    }

    if (machines.xorGate && state.unlocks.xorGate) {
      const m = machines.xorGate;
      animatePopIn(m.model, dt);
      if (m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.85 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.85;
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = null; m.slotB = null;
          m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const res = a ^ b;
          pushOutputTray(m.outItems, res ? 'xor1' : 'xor0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (res) sfxGateOk(); else sfxGateZero();
          const rk = (a !== b) ? 'XOR_01' : 'XOR_11';
          recordRule(rk, new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} ^ ${b} = ${res}`, res ? '#e9d5ff' : '#94a3b8');
        }
      }
    }

    if (machines.adder && state.unlocks.adder) {
      const m = machines.adder;
      animatePopIn(m.model, dt);
      if (m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.85 - Math.sin(m.procTimer * 9) * 0.28;
        if (m.procTimer >= 0.5) {
          m.procTimer = 0; m.model.piston.position.y = 1.85;
          const a = bitVal(m.slotA), b = bitVal(m.slotB);
          m.slotA = null; m.slotB = null;
          m.labelA.sNode.textContent = 'Empty'; m.labelB.sNode.textContent = 'Empty';
          const sum = a + b;
          pushOutputTray(m.outItems, sum === 2 ? 'num2' : sum === 1 ? '1' : '0', new THREE.Vector3(m.pos.x, 1.4, m.pos.z), m.outPos);
          if (sum === 2) { sfxGateOk(); recordRule('ADD_11', new THREE.Vector3(m.pos.x, 2.5, m.pos.z), '1 + 1 = 2 (10₂)!', '#fb923c'); }
          else { sfxGateZero(); spawnFloatText(new THREE.Vector3(m.pos.x, 2.4, m.pos.z), `${a} + ${b} = ${sum}`, '#cbd5e1'); }
        }
      }
    }

    if (machines.shifter && state.unlocks.shifter) {
      const m = machines.shifter;
      animatePopIn(m.model, dt);
      if (m.inQueue.length > 0 && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.85 - Math.sin(m.procTimer * 10) * 0.25;
        if (m.procTimer >= 0.48) {
          m.procTimer = 0; m.model.piston.position.y = 1.85;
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
      }
    }

    if (machines.bytePacker && state.unlocks.bytePacker) {
      const m = machines.bytePacker;
      animatePopIn(m.model, dt);
      if (m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.85 - Math.sin(m.procTimer * 8) * 0.3;
        if (m.procTimer >= 0.6) {
          m.procTimer = 0; m.model.piston.position.y = 1.85;
          m.slotA = null; m.slotB = null;
          m.labelA.sNode.textContent = '4..64'; m.labelB.sNode.textContent = '4..64';
          pushOutputTray(m.outItems, 'byte', new THREE.Vector3(m.pos.x, 1.5, m.pos.z), m.outPos);
          sfxUnlock();
          recordRule('BYTE_FF', new THREE.Vector3(m.pos.x, 2.7, m.pos.z), 'BYTE CRATE 0xFF!', '#fde047');
        }
      }
    }

    if (machines.kbForge && state.unlocks.kbForge) {
      const m = machines.kbForge;
      animatePopIn(m.model, dt);
      if (m.slotA !== null && m.slotB !== null && m.outItems.length < m.maxOut) {
        m.procTimer += dt;
        m.model.piston.position.y = 1.85 - Math.sin(m.procTimer * 8) * 0.3;
        if (m.procTimer >= 0.65) {
          m.procTimer = 0; m.model.piston.position.y = 1.85;
          m.slotA = null; m.slotB = null;
          m.labelA.sNode.textContent = '0xFF'; m.labelB.sNode.textContent = '0xFF';
          pushOutputTray(m.outItems, 'kb', new THREE.Vector3(m.pos.x, 1.5, m.pos.z), m.outPos);
          sfxStageUp();
          recordRule('KB_1024', new THREE.Vector3(m.pos.x, 2.7, m.pos.z), '1KB SERVER CUBE ($8,500)!', '#38bdf8');
        }
      }
    }
  }

  /* =========================================================================
     MAIN LOOP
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
      player.pos.x = Math.max(-BOUNDS, Math.min(BOUNDS, player.pos.x + wx * state.speed * dt));
      player.pos.z = Math.max(-BOUNDS, Math.min(BOUNDS, player.pos.z + wz * state.speed * dt));
      const targetRot = Math.atan2(wx, wz);
      let diff = targetRot - player.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.rotY += diff * Math.min(1, dt * 15);
      player.walkCycle += dt * 14;
    }

    player.char.root.position.copy(player.pos);
    player.char.root.rotation.y = player.rotY;
    animateRobot(player.char, moving, player.walkCycle, dt);

    const desiredCamX = player.pos.x * 0.68 + camOffset.x;
    const desiredCamZ = player.pos.z * 0.68 + camOffset.z;
    camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, dt * 5.5);
    camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, dt * 5.5);
    camera.lookAt(camera.position.x - camOffset.x, 0, camera.position.z - camOffset.z);

    handleInteractions(player, true, dt);
    updateWobbleStack(player, dt);
    updateMachines(dt);
    updateBots(dt);

    for (let i = flyItems.length - 1; i >= 0; i--) {
      const f = flyItems[i];
      f.t += dt / f.dur;
      const p = Math.min(1, f.t);
      f.mesh.position.lerpVectors(f.start, f.end, p);
      f.mesh.position.y += Math.sin(p * Math.PI) * f.arc;
      f.mesh.rotation.y += dt * 7;
      if (p >= 1) {
        flyItems.splice(i, 1);
        if (f.onDone) f.onDone();
      }
    }

    renderer.render(scene, camera);

    for (const lbl of worldLabels) {
      if (!lbl.visible) { lbl.el.style.display = 'none'; continue; }
      lbl.el.style.display = 'block';
      const sc = projectToScreen(lbl.pos);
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

  loadStage(0);
  if (animId) cancelAnimationFrame(animId);
  lastTime = performance.now();
  animId = requestAnimationFrame(tick);
})();
