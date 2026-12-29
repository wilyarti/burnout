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

  function playTone(freq, dur, type = 'sine', vol = 0.12, slideTo = null) {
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

  function sfxPickup(stackCount) {
    const base = 360 + Math.min(stackCount, 14) * 38;
    playTone(base, 0.085, 'triangle', 0.11, base * 1.25);
  }
  function sfxDrop() {
    playTone(300, 0.08, 'sine', 0.1, 210);
  }
  function sfxCoin() {
    playTone(880, 0.07, 'sine', 0.09, 1320);
  }
  function sfxGateOk() {
    playTone(523.25, 0.09, 'triangle', 0.12);
    setTimeout(() => playTone(659.25, 0.11, 'triangle', 0.12), 55);
    setTimeout(() => playTone(783.99, 0.14, 'triangle', 0.13), 110);
  }
  function sfxGateZero() {
    playTone(220, 0.11, 'sawtooth', 0.06, 175);
  }
  function sfxUnlock() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.18, 'triangle', 0.14), i * 65);
    });
  }

  /* =========================================================================
     BIT TYPES & VALUES
     ========================================================================= */
  const BIT_DEF = {
    '0':     { label: '0',   color: 0x38bdf8, text: '#e0f2fe', value: 2,  emissive: 0x0369a1 },
    '1':     { label: '1',   color: 0xf59e0b, text: '#fef3c7', value: 3,  emissive: 0xb45309 },
    'not1':  { label: '1*',  color: 0x10b981, text: '#d1fae5', value: 8,  emissive: 0x047857 },
    'not0':  { label: '0*',  color: 0x2dd4bf, text: '#ccfbf1', value: 8,  emissive: 0x0f766e },
    'and1':  { label: '1&',  color: 0xfacc15, text: '#fef9c3', value: 24, emissive: 0xa16207 },
    'and0':  { label: '0&',  color: 0x64748b, text: '#e2e8f0', value: 5,  emissive: 0x334155 },
    'xor1':  { label: '1^',  color: 0xc084fc, text: '#f3e8ff', value: 40, emissive: 0x7e22ce },
    'xor0':  { label: '0^',  color: 0x64748b, text: '#e2e8f0', value: 6,  emissive: 0x334155 },
  };
  function bitVal(kind) {
    return (kind === '1' || kind === 'not1' || kind === 'and1' || kind === 'xor1') ? 1 : 0;
  }

  /* =========================================================================
     THREE.JS SCENE & ISOMETRIC CAMERA
     ========================================================================= */
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x1b263b);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x1b263b, 38, 68);

  let frustumSize = 19;
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 120);
  const camOffset = new THREE.Vector3(16, 18, 16);
  camera.position.copy(camOffset);
  camera.lookAt(0, 0, 0);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / Math.max(h, 1);
    frustumSize = w < 640 ? 22 : 18;
    camera.left = (-frustumSize * aspect) / 2;
    camera.right = (frustumSize * aspect) / 2;
    camera.top = frustumSize / 2;
    camera.bottom = -frustumSize / 2;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 0.78);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.92);
  dirLight.position.set(14, 26, 12);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  const d = 18;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 60;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);

  /* =========================================================================
     PROCEDURAL CANVAS TEXTURES (Crisp Bit Faces & Floor Grid)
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
    g.strokeStyle = 'rgba(255,255,255,0.42)';
    g.lineWidth = 10;
    g.strokeRect(8, 8, 112, 112);
    g.fillStyle = def.text;
    g.font = '900 66px Inter, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(def.label, 64, 68);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.35,
      metalness: 0.08,
      emissive: new THREE.Color(def.emissive),
      emissiveIntensity: 0.16,
    });
    bitTextureCache[kind] = mat;
    return mat;
  }

  function makeFloorTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#25334a';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(148, 163, 184, 0.13)';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 253, 253);
    g.fillStyle = 'rgba(255,255,255,0.03)';
    g.fillRect(10, 10, 236, 236);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    return tex;
  }

  /* =========================================================================
     FACTORY PLATFORM & DECOR
     ========================================================================= */
  const BOUNDS = 10.6;
  const floorGeo = new THREE.BoxGeometry(24, 1.2, 24);
  const floorMat = new THREE.MeshStandardMaterial({ map: makeFloorTexture(), roughness: 0.85 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.6;
  floor.receiveShadow = true;
  scene.add(floor);

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
  [
    [24.4, 0.35, 0.35, 0, 0.12, -12.0],
    [24.4, 0.35, 0.35, 0, 0.12,  12.0],
    [0.35, 0.35, 24.4, -12.0, 0.12, 0],
    [0.35, 0.35, 24.4,  12.0, 0.12, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rimMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
  });

  const bitGeo = new THREE.BoxGeometry(0.62, 0.44, 0.62);
  const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.55 });

  function createBitMesh(kind) {
    const m = new THREE.Mesh(bitGeo, getBitMaterials(kind));
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /* =========================================================================
     CHARACTER BUILDER (Player + Helper Bot)
     ========================================================================= */
  function createCharacter(bodyColor, visorColor, scale = 1) {
    const root = new THREE.Group();

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.92, 0.78),
      new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.35 })
    );
    body.position.y = 0.72;
    body.castShadow = true;
    root.add(body);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.62, 0.72),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    head.position.y = 1.48;
    head.castShadow = true;
    root.add(head);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.24, 0.08),
      new THREE.MeshStandardMaterial({ color: visorColor, emissive: visorColor, emissiveIntensity: 0.45 })
    );
    visor.position.set(0, 1.5, 0.36);
    root.add(visor);

    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.14, 0.58),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 })
    );
    pack.position.set(0, 0.85, -0.58);
    pack.castShadow = true;
    root.add(pack);

    const legGeo = new THREE.BoxGeometry(0.26, 0.36, 0.28);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const legL = new THREE.Mesh(legGeo, legMat);
    legL.position.set(-0.22, 0.18, 0);
    legL.castShadow = true;
    const legR = new THREE.Mesh(legGeo, legMat);
    legR.position.set(0.22, 0.18, 0);
    legR.castShadow = true;
    root.add(legL, legR);

    root.scale.setScalar(scale);
    scene.add(root);
    return { root, body, head, legL, legR, pack };
  }

  /* =========================================================================
     PAD / RING VISUAL HELPER
     ========================================================================= */
  function createFloorPad(x, z, radius, colorHex, ringHex) {
    const g = new THREE.Group();
    g.position.set(x, 0.02, z);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.06, 28),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.7, transparent: true, opacity: 0.45 })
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

  function createProgressRing(x, z, radius) {
    const g = new THREE.Group();
    g.position.set(x, 0.07, z);
    const bg = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.22, radius, 32),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    bg.rotation.x = -Math.PI / 2;
    g.add(bg);

    const fillMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
    const fill = new THREE.Mesh(new THREE.RingGeometry(radius - 0.2, radius - 0.02, 32, 1, 0, 0.01), fillMat);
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

  /* =========================================================================
     MACHINE 3D MODELS
     ========================================================================= */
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
      new THREE.CylinderGeometry(0.65, 0.8, 1.0, 16),
      new THREE.MeshStandardMaterial({ color: def.color, emissive: def.emissive, emissiveIntensity: 0.25, roughness: 0.3 })
    );
    emitter.position.set(-0.55, 0.85, -0.55);
    emitter.castShadow = true;
    g.add(emitter);

    scene.add(g);
    return g;
  }

  function createGateMachineModel(x, z, mainColor, accentColor, isDual) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(isDual ? 3.2 : 2.3, 1.35, 2.2),
      new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.35 })
    );
    chassis.position.y = 0.68;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(isDual ? 2.5 : 1.7, 0.35, 1.6),
      new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.32, roughness: 0.25 })
    );
    cap.position.y = 1.5;
    cap.castShadow = true;
    g.add(cap);

    const piston = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.7, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    piston.position.y = 1.85;
    piston.castShadow = true;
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
      new THREE.BoxGeometry(3.4, 0.32, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45 })
    );
    deck.position.y = 0.16;
    deck.receiveShadow = true;
    deck.castShadow = true;
    g.add(deck);

    const archL = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 2.0, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })
    );
    archL.position.set(-1.45, 1.15, -1.0);
    archL.castShadow = true;
    const archR = archL.clone();
    archR.position.x = 1.45;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(3.22, 0.35, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.25, roughness: 0.3 })
    );
    bar.position.set(0, 2.15, -1.0);
    bar.castShadow = true;
    g.add(archL, archR, bar);
    scene.add(g);
    return g;
  }

  function createBeltVisual(fromPos, toPos, colorHex) {
    const dx = toPos.x - fromPos.x;
    const dz = toPos.z - fromPos.z;
    const len = Math.hypot(dx, dz);
    const g = new THREE.Group();
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.12, len),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
    );
    belt.receiveShadow = true;
    g.add(belt);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.14, len - 0.2),
      new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.4 })
    );
    g.add(stripe);

    g.position.set((fromPos.x + toPos.x) / 2, 0.08, (fromPos.z + toPos.z) / 2);
    g.rotation.y = Math.atan2(dx, dz);
    g.visible = false;
    scene.add(g);
    return g;
  }

  /* =========================================================================
     FLYING PARABOLIC ITEMS & FLOATING TEXT
     ========================================================================= */
  const flyItems = [];
  function launchFlyItem(mesh, startPos, targetPos, duration, arcHeight, onDone) {
    scene.add(mesh);
    flyItems.push({
      mesh,
      start: startPos.clone(),
      end: targetPos.clone(),
      t: 0,
      dur: duration,
      arc: arcHeight,
      onDone,
    });
  }

  const floatLayer = document.getElementById('float-layer');
  const floatingTexts = [];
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
    floatingTexts.push({ el, pos: worldPos.clone(), t: 0, dur: 1.15 });
  }

  /* =========================================================================
     WORLD LABELS FOR STATIONS / PADS
     ========================================================================= */
  const worldLabels = [];
  function createWorldLabel(pos, title, sub, isLocked = false) {
    const el = document.createElement('div');
    el.className = 'pad-label' + (isLocked ? ' locked' : '');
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

  /* =========================================================================
     DISCOVERED LOGIC RULES (10 REAL TRUTH-TABLE ROWS)
     ========================================================================= */
  const LOGIC_RULES = [
    { id: 'NOT_0',   gate: 'NOT (!A)', expr: '!0 = 1' },
    { id: 'NOT_1',   gate: 'NOT (!A)', expr: '!1 = 0' },
    { id: 'AND_00',  gate: 'AND (A&B)', expr: '0 & 0 = 0' },
    { id: 'AND_01',  gate: 'AND (A&B)', expr: '0 & 1 = 0' },
    { id: 'AND_10',  gate: 'AND (A&B)', expr: '1 & 0 = 0' },
    { id: 'AND_11',  gate: 'AND (A&B)', expr: '1 & 1 = 1' },
    { id: 'XOR_00',  gate: 'XOR (A^B)', expr: '0 ^ 0 = 0' },
    { id: 'XOR_01',  gate: 'XOR (A^B)', expr: '0 ^ 1 = 1' },
    { id: 'XOR_10',  gate: 'XOR (A^B)', expr: '1 ^ 0 = 1' },
    { id: 'XOR_11',  gate: 'XOR (A^B)', expr: '1 ^ 1 = 0' },
  ];

  /* =========================================================================
     GAME STATE
     ========================================================================= */
  const state = {
    cash: 10,
    capacity: 6,
    speed: 7.4,
    upgradeLv: 1,
    hasMoved: false,
    discovered: new Set(),
    botMode: 'ship',
    unlocks: {
      notGate: false,
      andGate: false,
      xorGate: false,
      helperBot: false,
      ifBelt: false,
    },
  };

  const player = {
    char: createCharacter(0x3b82f6, 0x38bdf8, 1),
    pos: new THREE.Vector3(-2.6, 0, 4.2),
    rotY: 0,
    walkCycle: 0,
    stack: [],
    pickupCooldown: 0,
    dropCooldown: 0,
    drainCooldown: 0,
  };
  player.char.root.position.copy(player.pos);

  const bot = {
    active: false,
    char: createCharacter(0x10b981, 0xfef08a, 0.85),
    pos: new THREE.Vector3(6.8, 0, 5.5),
    rotY: 0,
    walkCycle: 0,
    stack: [],
    capacity: 4,
    speed: 5.8,
    cooldown: 0,
  };
  bot.char.root.visible = false;
  bot.char.root.position.copy(bot.pos);

  /* =========================================================================
     STATIONS: SPAWNERS, SHIPPING DOCK, GATES, UNLOCK PADS
     ========================================================================= */
  const spawners = [
    {
      kind: '0',
      pos: new THREE.Vector3(-6.2, 0, 4.4),
      trayPos: new THREE.Vector3(-5.2, 0.35, 4.4),
      items: [],
      maxItems: 5,
      timer: 0,
      interval: 1.05,
    },
    {
      kind: '1',
      pos: new THREE.Vector3(-6.2, 0, -0.8),
      trayPos: new THREE.Vector3(-5.2, 0.35, -0.8),
      items: [],
      maxItems: 5,
      timer: 0,
      interval: 1.05,
    },
  ];

  spawners.forEach((sp) => {
    createSpawnerModel(sp.pos.x, sp.pos.z, sp.kind);
    createFloorPad(sp.pos.x + 1.0, sp.pos.z, 1.45, 0x1e293b, BIT_DEF[sp.kind].color);
    createWorldLabel(new THREE.Vector3(sp.pos.x, 1.7, sp.pos.z), `BIT ${sp.kind}`, `Spawn ${sp.kind}`);
  });

  const shipDock = {
    pos: new THREE.Vector3(0.2, 0, 8.2),
    radius: 2.1,
  };
  createShipDockModel(shipDock.pos.x, shipDock.pos.z);
  createFloorPad(shipDock.pos.x, shipDock.pos.z - 0.6, 1.85, 0x0f766e, 0x34d399);
  createWorldLabel(new THREE.Vector3(shipDock.pos.x, 2.5, shipDock.pos.z - 1.0), 'SHIP & SELL', 'Drop any bits for $');

  const notMachine = {
    id: 'notGate',
    pos: new THREE.Vector3(0.2, 0, 1.0),
    inPos: new THREE.Vector3(-1.4, 0, 1.0),
    outPos: new THREE.Vector3(1.8, 0, 1.0),
    inQueue: [],
    outItems: [],
    maxOut: 6,
    procTimer: 0,
    model: createGateMachineModel(0.2, 1.0, 0x0d9488, 0x2dd4bf, false),
    inPad: null,
    outPad: null,
    label: createWorldLabel(new THREE.Vector3(0.2, 2.45, 1.0), 'NOT GATE (!A)', 'Flips 0↔1 · $8', false),
  };
  notMachine.label.visible = false;

  const andMachine = {
    id: 'andGate',
    pos: new THREE.Vector3(0.2, 0, -4.6),
    inAPos: new THREE.Vector3(-1.3, 0, -2.8),
    inBPos: new THREE.Vector3(1.3, 0, -2.8),
    outPos: new THREE.Vector3(2.8, 0, -4.6),
    slotA: null,
    slotB: null,
    outItems: [],
    maxOut: 6,
    procTimer: 0,
    model: createGateMachineModel(0.2, -4.6, 0xd97706, 0xfacc15, true),
    label: createWorldLabel(new THREE.Vector3(0.2, 2.55, -4.6), 'AND PRESS (A&B)', '1+1 → $24 Gold!', false),
    labelA: createWorldLabel(new THREE.Vector3(-1.3, 0.9, -2.8), 'IN A', 'Empty', false),
    labelB: createWorldLabel(new THREE.Vector3(1.3, 0.9, -2.8), 'IN B', 'Empty', false),
  };
  andMachine.label.visible = false;
  andMachine.labelA.visible = false;
  andMachine.labelB.visible = false;

  const xorMachine = {
    id: 'xorGate',
    pos: new THREE.Vector3(7.4, 0, -3.8),
    inAPos: new THREE.Vector3(6.2, 0, -1.9),
    inBPos: new THREE.Vector3(8.6, 0, -1.9),
    outPos: new THREE.Vector3(7.4, 0, -6.2),
    slotA: null,
    slotB: null,
    outItems: [],
    maxOut: 6,
    procTimer: 0,
    model: createGateMachineModel(7.4, -3.8, 0x7e22ce, 0xc084fc, true),
    label: createWorldLabel(new THREE.Vector3(7.4, 2.55, -3.8), 'XOR FORGE (A^B)', '1+0 → $40 Neon!', false),
    labelA: createWorldLabel(new THREE.Vector3(6.2, 0.9, -1.9), 'IN A', 'Empty', false),
    labelB: createWorldLabel(new THREE.Vector3(8.6, 0.9, -1.9), 'IN B', 'Empty', false),
  };
  xorMachine.label.visible = false;
  xorMachine.labelA.visible = false;
  xorMachine.labelB.visible = false;

  const ifBelt1 = createBeltVisual(spawners[0].pos, notMachine.inPos, 0x38bdf8);
  const ifBelt2 = createBeltVisual(spawners[1].pos, andMachine.inAPos, 0xf59e0b);
  let ifBeltTimer = 0;

  /* =========================================================================
     UNLOCK PADS (Stand inside to drain cash & pop-in machines)
     ========================================================================= */
  const unlockPads = [
    {
      id: 'notGate',
      title: 'UNLOCK NOT GATE',
      pos: new THREE.Vector3(0.2, 0, 1.0),
      radius: 1.55,
      cost: 15,
      paid: 0,
      done: false,
      visible: true,
      onUnlock: () => activateNotGate(),
    },
    {
      id: 'upgrade',
      title: 'SPEED & STACK +',
      pos: new THREE.Vector3(-5.8, 0, 8.0),
      radius: 1.45,
      cost: 40,
      paid: 0,
      done: false,
      repeatable: true,
      visible: true,
      onUnlock: () => applyUpgrade(),
    },
    {
      id: 'andGate',
      title: 'UNLOCK AND PRESS',
      pos: new THREE.Vector3(0.2, 0, -4.6),
      radius: 1.65,
      cost: 50,
      paid: 0,
      done: false,
      visible: false,
      onUnlock: () => activateAndGate(),
    },
    {
      id: 'xorGate',
      title: 'UNLOCK XOR FORGE',
      pos: new THREE.Vector3(7.4, 0, -3.8),
      radius: 1.65,
      cost: 100,
      paid: 0,
      done: false,
      visible: false,
      onUnlock: () => activateXorGate(),
    },
    {
      id: 'helperBot',
      title: 'HIRE LOOP BOT',
      pos: new THREE.Vector3(6.8, 0, 4.8),
      radius: 1.55,
      cost: 120,
      paid: 0,
      done: false,
      visible: false,
      onUnlock: () => activateHelperBot(),
    },
    {
      id: 'ifBelt',
      title: 'IF AUTO-BELTS',
      pos: new THREE.Vector3(-3.2, 0, -2.5),
      radius: 1.45,
      cost: 180,
      paid: 0,
      done: false,
      visible: false,
      onUnlock: () => activateIfBelt(),
    },
  ];

  unlockPads.forEach((pad) => {
    pad.floor = createFloorPad(pad.pos.x, pad.pos.z, pad.radius, 0x0f172a, 0xfacc15);
    pad.ring = createProgressRing(pad.pos.x, pad.pos.z, pad.radius);
    pad.label = createWorldLabel(new THREE.Vector3(pad.pos.x, 0.9, pad.pos.z), pad.title, `$${pad.cost}`, true);
    setPadVisibility(pad, pad.visible);
  });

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

  function activateNotGate() {
    state.unlocks.notGate = true;
    notMachine.model.group.visible = true;
    notMachine.model.popTime = 0.001;
    notMachine.inPad = createFloorPad(notMachine.inPos.x, notMachine.inPos.z, 1.1, 0x1e293b, 0x38bdf8);
    notMachine.outPad = createFloorPad(notMachine.outPos.x, notMachine.outPos.z, 1.1, 0x064e3b, 0x10b981);
    notMachine.label.visible = true;
    showPadById('andGate');
    showPadById('helperBot');
    spawnFloatText(new THREE.Vector3(0.2, 2.2, 1.0), 'NOT GATE READY!', '#34d399');
    updateGoal();
  }

  function activateAndGate() {
    state.unlocks.andGate = true;
    andMachine.model.group.visible = true;
    andMachine.model.popTime = 0.001;
    createFloorPad(andMachine.inAPos.x, andMachine.inAPos.z, 1.05, 0x1e293b, 0xf59e0b);
    createFloorPad(andMachine.inBPos.x, andMachine.inBPos.z, 1.05, 0x1e293b, 0xf59e0b);
    createFloorPad(andMachine.outPos.x, andMachine.outPos.z, 1.15, 0x713f12, 0xfacc15);
    andMachine.label.visible = true;
    andMachine.labelA.visible = true;
    andMachine.labelB.visible = true;
    showPadById('xorGate');
    showPadById('ifBelt');
    spawnFloatText(new THREE.Vector3(0.2, 2.3, -4.6), 'AND PRESS READY!', '#fde047');
    updateGoal();
  }

  function activateXorGate() {
    state.unlocks.xorGate = true;
    xorMachine.model.group.visible = true;
    xorMachine.model.popTime = 0.001;
    createFloorPad(xorMachine.inAPos.x, xorMachine.inAPos.z, 1.05, 0x1e293b, 0xc084fc);
    createFloorPad(xorMachine.inBPos.x, xorMachine.inBPos.z, 1.05, 0x1e293b, 0xc084fc);
    createFloorPad(xorMachine.outPos.x, xorMachine.outPos.z, 1.15, 0x581c87, 0xd8b4fe);
    xorMachine.label.visible = true;
    xorMachine.labelA.visible = true;
    xorMachine.labelB.visible = true;
    spawnFloatText(new THREE.Vector3(7.4, 2.3, -3.8), 'XOR FORGE READY!', '#e9d5ff');
    updateGoal();
  }

  function activateHelperBot() {
    state.unlocks.helperBot = true;
    bot.active = true;
    bot.char.root.visible = true;
    document.getElementById('bot-bar').classList.add('visible');
    spawnFloatText(new THREE.Vector3(6.8, 2.0, 4.8), 'WHILE(true) BOT ONLINE!', '#7dd3fc');
    updateGoal();
  }

  function activateIfBelt() {
    state.unlocks.ifBelt = true;
    ifBelt1.visible = true;
    ifBelt2.visible = true;
    spawnFloatText(new THREE.Vector3(-3.2, 1.8, -2.5), 'IF (bit==1) → AND else NOT!', '#38bdf8');
    updateGoal();
  }

  function applyUpgrade() {
    const pad = unlockPads.find((u) => u.id === 'upgrade');
    state.upgradeLv += 1;
    state.capacity += 4;
    state.speed += 0.9;
    spawnFloatText(new THREE.Vector3(pad.pos.x, 2.0, pad.pos.z), `LV ${state.upgradeLv}: CARRY ${state.capacity}!`, '#38bdf8');
    if (state.upgradeLv >= 4) {
      pad.done = true;
      setPadVisibility(pad, false);
    } else {
      pad.done = false;
      pad.paid = 0;
      pad.cost = Math.round(pad.cost * 1.9);
      pad.ring.setProgress(0);
      pad.label.sNode.textContent = `$${pad.cost}`;
    }
    updateHUD();
  }

  /* =========================================================================
     HUD & MODAL UPDATES (Strict CSP — zero innerHTML)
     ========================================================================= */
  const cashEl = document.getElementById('cash-val');
  const stackEl = document.getElementById('stack-val');
  const logCountEl = document.getElementById('log-count');
  const goalTextEl = document.getElementById('goal-text');
  const hintPillEl = document.getElementById('hint-pill');

  function updateHUD() {
    cashEl.textContent = Math.floor(state.cash).toLocaleString();
    stackEl.textContent = `${player.stack.length} / ${state.capacity}`;
    logCountEl.textContent = `${state.discovered.size}/${LOGIC_RULES.length}`;
  }

  function updateGoal() {
    if (!state.unlocks.notGate) {
      goalTextEl.textContent = 'Grab 0s/1s, ship them at the green dock, then unlock NOT Gate ($15)';
    } else if (!state.unlocks.andGate) {
      goalTextEl.textContent = 'Drop bits into NOT Gate for $8 chips, then unlock AND Press ($50)';
    } else if (!state.unlocks.xorGate) {
      goalTextEl.textContent = 'Feed 1 + 1 into AND Press for $24 Gold, then unlock XOR Forge ($100)';
    } else if (!state.unlocks.helperBot) {
      goalTextEl.textContent = 'Feed 1 + 0 into XOR Forge for $40 Neon, then hire Loop Bot ($120)';
    } else if (!state.unlocks.ifBelt) {
      goalTextEl.textContent = 'Unlock IF Auto-Belts ($180) to automate your logic factory!';
    } else if (state.discovered.size < LOGIC_RULES.length) {
      goalTextEl.textContent = `Factory automated! Trigger all 10 logic combinations (${state.discovered.size}/10)`;
    } else {
      goalTextEl.textContent = 'All 10 Logic Rules discovered! You built a running Bit Factory!';
    }
  }

  function recordRule(ruleId, worldPos, labelText, color) {
    const isNew = !state.discovered.has(ruleId);
    state.discovered.add(ruleId);
    spawnFloatText(worldPos, isNew ? `NEW! ${labelText}` : labelText, color);
    updateHUD();
    updateGoal();
  }

  function renderLogicModal() {
    const grid = document.getElementById('gate-grid');
    grid.replaceChildren();
    const groups = ['NOT (!A)', 'AND (A&B)', 'XOR (A^B)'];
    groups.forEach((gName) => {
      const card = document.createElement('div');
      card.className = 'gate-card';
      const h3 = document.createElement('h3');
      const rows = LOGIC_RULES.filter((r) => r.gate === gName);
      const foundCount = rows.filter((r) => state.discovered.has(r.id)).length;
      const titleSpan = document.createElement('span');
      titleSpan.textContent = gName;
      const countSpan = document.createElement('span');
      countSpan.textContent = `${foundCount}/${rows.length}`;
      h3.appendChild(titleSpan);
      h3.appendChild(countSpan);
      card.appendChild(h3);

      rows.forEach((r) => {
        const found = state.discovered.has(r.id);
        const row = document.createElement('div');
        row.className = 'tt-row' + (found ? ' found' : '');
        const exprSpan = document.createElement('span');
        exprSpan.textContent = found ? r.expr : '???';
        const badgeSpan = document.createElement('span');
        badgeSpan.className = 'badge';
        badgeSpan.textContent = found ? 'OK' : 'LOCK';
        row.appendChild(exprSpan);
        row.appendChild(badgeSpan);
        card.appendChild(row);
      });
      grid.appendChild(card);
    });
  }

  /* =========================================================================
     UI EVENT LISTENERS
     ========================================================================= */
  const modalBackdrop = document.getElementById('modal-backdrop');
  document.getElementById('btn-log').addEventListener('click', () => {
    ensureAudio();
    renderLogicModal();
    modalBackdrop.classList.add('open');
  });
  document.getElementById('btn-close-modal').addEventListener('click', () => {
    modalBackdrop.classList.remove('open');
  });
  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) modalBackdrop.classList.remove('open');
  });

  const btnMute = document.getElementById('btn-mute');
  btnMute.addEventListener('click', () => {
    muted = !muted;
    btnMute.textContent = muted ? 'Sound: OFF' : 'Sound: ON';
    if (!muted) ensureAudio();
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    window.location.reload();
  });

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
     INPUT: VIRTUAL JOYSTICK + WASD / ARROWS
     ========================================================================= */
  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    ensureAudio();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  const joyBase = document.getElementById('joy-base');
  const joyKnob = document.getElementById('joy-knob');
  const joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, maxR: 42 };

  function onPointerDown(e) {
    if (e.target.closest('#hud-top, #bot-bar, #modal-backdrop')) return;
    ensureAudio();
    joy.active = true;
    joy.id = e.pointerId;
    joy.ox = e.clientX;
    joy.oy = e.clientY;
    joy.dx = 0;
    joy.dy = 0;
    joyBase.style.left = `${joy.ox}px`;
    joyBase.style.top = `${joy.oy}px`;
    joyBase.style.display = 'block';
    joyKnob.style.transform = 'translate(-50%, -50%)';
  }
  function onPointerMove(e) {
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
  }
  function onPointerUp(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    joy.active = false;
    joy.dx = 0;
    joy.dy = 0;
    joyBase.style.display = 'none';
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  /* =========================================================================
     STACK HELPERS (Wobbling Damped Lerp Cascade)
     ========================================================================= */
  function addToStack(actor, kind, fromWorldPos) {
    const mesh = createBitMesh(kind);
    const item = { kind, mesh, x: actor.pos.x, z: actor.pos.z };
    const idx = actor.stack.length;
    actor.stack.push(item);

    const dest = getStackSlotWorld(actor, idx);
    mesh.visible = false;
    const flyMesh = createBitMesh(kind);
    launchFlyItem(flyMesh, fromWorldPos, dest, 0.22, 1.5, () => {
      scene.remove(flyMesh);
      mesh.visible = true;
      scene.add(mesh);
    });
    if (actor === player) {
      sfxPickup(actor.stack.length);
      updateHUD();
    }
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

  function getStackSlotWorld(actor, idx) {
    const backX = actor.pos.x - Math.sin(actor.rotY) * 0.62;
    const backZ = actor.pos.z - Math.cos(actor.rotY) * 0.62;
    return new THREE.Vector3(backX, 1.15 + idx * 0.45, backZ);
  }

  function updateWobbleStack(actor, dt) {
    const baseBackX = actor.pos.x - Math.sin(actor.rotY) * 0.62;
    const baseBackZ = actor.pos.z - Math.cos(actor.rotY) * 0.62;
    let prevX = baseBackX;
    let prevZ = baseBackZ;

    for (let i = 0; i < actor.stack.length; i++) {
      const it = actor.stack[i];
      const followSpeed = Math.max(8, 22 - i * 0.9);
      const alpha = 1 - Math.exp(-followSpeed * dt);
      it.x += (prevX - it.x) * alpha;
      it.z += (prevZ - it.z) * alpha;
      it.mesh.position.set(it.x, 1.15 + i * 0.45, it.z);
      it.mesh.rotation.y = actor.rotY;
      it.mesh.rotation.z = (prevX - it.x) * -0.45;
      it.mesh.rotation.x = (prevZ - it.z) * 0.45;
      prevX = it.x;
      prevZ = it.z;
    }
  }

  /* =========================================================================
     MACHINE OUTPUT TRAY HELPER
     ========================================================================= */
  function pushOutputTray(arr, kind, originPos, trayPos) {
    const mesh = createBitMesh(kind);
    const idx = arr.length;
    const target = new THREE.Vector3(
      trayPos.x + ((idx % 2) - 0.5) * 0.68,
      0.32 + Math.floor(idx / 2) * 0.46,
      trayPos.z
    );
    const entry = { kind, mesh, ready: false };
    arr.push(entry);
    launchFlyItem(mesh, originPos, target, 0.28, 1.7, () => {
      mesh.position.copy(target);
      entry.ready = true;
    });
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

  /* =========================================================================
     STATION INTERACTIONS (SHARED BY PLAYER & HELPER BOT)
     ========================================================================= */
  function dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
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
        const pickupCenter = { x: sp.pos.x + 1.0, z: sp.pos.z };
        if (dist2D(actor.pos, pickupCenter) < 1.65 && sp.items.length > 0) {
          if (takeOutputTray(sp.items, actor)) {
            if (isPlayer) actor.pickupCooldown = 0.13;
            else actor.cooldown = 0.2;
            break;
          }
        }
      }
    }

    if (canDrop && actor.stack.length > 0 && dist2D(actor.pos, { x: shipDock.pos.x, z: shipDock.pos.z - 0.6 }) < 2.15) {
      const popped = popFromStack(actor);
      if (popped) {
        const val = BIT_DEF[popped.kind].value;
        const fly = createBitMesh(popped.kind);
        const start = getStackSlotWorld(actor, actor.stack.length);
        const dest = new THREE.Vector3(shipDock.pos.x, 0.7, shipDock.pos.z);
        launchFlyItem(fly, start, dest, 0.24, 1.8, () => {
          scene.remove(fly);
          state.cash += val;
          sfxCoin();
          spawnFloatText(new THREE.Vector3(shipDock.pos.x, 1.8, shipDock.pos.z), `+$${val}`, '#fde047');
          updateHUD();
        });
        if (isPlayer) actor.dropCooldown = 0.11;
        else actor.cooldown = 0.16;
      }
    }

    if (state.unlocks.notGate) {
      if (canDrop && actor.stack.length > 0 && notMachine.inQueue.length < 4 && dist2D(actor.pos, notMachine.inPos) < 1.35) {
        const popped = popFromStack(actor, (it) => it.kind === '0' || it.kind === '1');
        if (popped) {
          const fly = createBitMesh(popped.kind);
          const start = getStackSlotWorld(actor, actor.stack.length);
          launchFlyItem(fly, start, new THREE.Vector3(notMachine.pos.x, 1.1, notMachine.pos.z), 0.22, 1.4, () => {
            scene.remove(fly);
            notMachine.inQueue.push(popped.kind);
          });
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.15; }
          else actor.cooldown = 0.22;
        }
      }
      if (canPick && actor.stack.length < cap && notMachine.outItems.length > 0 && dist2D(actor.pos, notMachine.outPos) < 1.35) {
        if (takeOutputTray(notMachine.outItems, actor)) {
          if (isPlayer) actor.pickupCooldown = 0.13;
          else actor.cooldown = 0.2;
        }
      }
    }

    if (state.unlocks.andGate) {
      if (canDrop && actor.stack.length > 0) {
        if (andMachine.slotA === null && dist2D(actor.pos, andMachine.inAPos) < 1.25) {
          const popped = popFromStack(actor);
          if (popped) {
            const b = bitVal(popped.kind);
            andMachine.slotA = b;
            andMachine.labelA.sNode.textContent = `Loaded: ${b}`;
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(andMachine.inAPos.x, 0.8, andMachine.inAPos.z), 0.2, 1.2, () => scene.remove(fly));
            if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.22; } else actor.cooldown = 0.25;
          }
        } else if (andMachine.slotB === null && dist2D(actor.pos, andMachine.inBPos) < 1.25) {
          const popped = popFromStack(actor);
          if (popped) {
            const b = bitVal(popped.kind);
            andMachine.slotB = b;
            andMachine.labelB.sNode.textContent = `Loaded: ${b}`;
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(andMachine.inBPos.x, 0.8, andMachine.inBPos.z), 0.2, 1.2, () => scene.remove(fly));
            if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.22; } else actor.cooldown = 0.25;
          }
        }
      }
      if (canPick && actor.stack.length < cap && andMachine.outItems.length > 0 && dist2D(actor.pos, andMachine.outPos) < 1.45) {
        if (takeOutputTray(andMachine.outItems, actor)) {
          if (isPlayer) actor.pickupCooldown = 0.13; else actor.cooldown = 0.2;
        }
      }
    }

    if (state.unlocks.xorGate) {
      if (canDrop && actor.stack.length > 0) {
        if (xorMachine.slotA === null && dist2D(actor.pos, xorMachine.inAPos) < 1.25) {
          const popped = popFromStack(actor);
          if (popped) {
            const b = bitVal(popped.kind);
            xorMachine.slotA = b;
            xorMachine.labelA.sNode.textContent = `Loaded: ${b}`;
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(xorMachine.inAPos.x, 0.8, xorMachine.inAPos.z), 0.2, 1.2, () => scene.remove(fly));
            if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.22; } else actor.cooldown = 0.25;
          }
        } else if (xorMachine.slotB === null && dist2D(actor.pos, xorMachine.inBPos) < 1.25) {
          const popped = popFromStack(actor);
          if (popped) {
            const b = bitVal(popped.kind);
            xorMachine.slotB = b;
            xorMachine.labelB.sNode.textContent = `Loaded: ${b}`;
            const fly = createBitMesh(popped.kind);
            launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(xorMachine.inBPos.x, 0.8, xorMachine.inBPos.z), 0.2, 1.2, () => scene.remove(fly));
            if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.22; } else actor.cooldown = 0.25;
          }
        }
      }
      if (canPick && actor.stack.length < cap && xorMachine.outItems.length > 0 && dist2D(actor.pos, xorMachine.outPos) < 1.45) {
        if (takeOutputTray(xorMachine.outItems, actor)) {
          if (isPlayer) actor.pickupCooldown = 0.13; else actor.cooldown = 0.2;
        }
      }
    }

    if (isPlayer && actor.drainCooldown <= 0 && state.cash >= 1) {
      for (const pad of unlockPads) {
        if (!pad.visible || pad.done) continue;
        if (dist2D(actor.pos, pad.pos) < pad.radius + 0.35) {
          const remaining = pad.cost - pad.paid;
          const chunk = Math.min(remaining, Math.max(1, Math.ceil(pad.cost / 18)), Math.floor(state.cash));
          if (chunk > 0) {
            state.cash -= chunk;
            pad.paid += chunk;
            pad.ring.setProgress(pad.paid / pad.cost);
            pad.label.sNode.textContent = `$${Math.max(0, pad.cost - pad.paid)}`;
            actor.drainCooldown = 0.065;
            sfxCoin();
            updateHUD();

            const coin = new THREE.Mesh(coinGeo, coinMat);
            const from = new THREE.Vector3(actor.pos.x, 1.2, actor.pos.z);
            const to = new THREE.Vector3(pad.pos.x, 0.2, pad.pos.z);
            launchFlyItem(coin, from, to, 0.2, 1.4, () => scene.remove(coin));

            if (pad.paid >= pad.cost) {
              sfxUnlock();
              if (!pad.repeatable) {
                pad.done = true;
                setPadVisibility(pad, false);
              }
              pad.onUnlock();
            }
            break;
          }
        }
      }
    }
  }

  /* =========================================================================
     HELPER BOT AI (Literal WHILE(true) Loop)
     ========================================================================= */
  function updateHelperBot(dt) {
    if (!bot.active) return;
    let target = null;

    if (state.botMode === 'ship') {
      if (bot.stack.length >= bot.capacity) {
        target = new THREE.Vector3(shipDock.pos.x, 0, shipDock.pos.z - 0.6);
      } else if (state.unlocks.xorGate && xorMachine.outItems.some((i) => i.ready)) {
        target = xorMachine.outPos;
      } else if (state.unlocks.andGate && andMachine.outItems.some((i) => i.ready)) {
        target = andMachine.outPos;
      } else if (state.unlocks.notGate && notMachine.outItems.some((i) => i.ready)) {
        target = notMachine.outPos;
      } else if (bot.stack.length > 0) {
        target = new THREE.Vector3(shipDock.pos.x, 0, shipDock.pos.z - 0.6);
      } else {
        target = new THREE.Vector3(spawners[1].pos.x + 1.0, 0, spawners[1].pos.z);
      }
    } else if (state.botMode === 'not') {
      const hasRaw0 = bot.stack.some((s) => s.kind === '0');
      if (hasRaw0 && state.unlocks.notGate) {
        target = notMachine.inPos;
      } else if (bot.stack.length > 0 && !hasRaw0) {
        target = new THREE.Vector3(shipDock.pos.x, 0, shipDock.pos.z - 0.6);
      } else {
        target = new THREE.Vector3(spawners[0].pos.x + 1.0, 0, spawners[0].pos.z);
      }
    } else if (state.botMode === 'and') {
      const has1 = bot.stack.some((s) => bitVal(s.kind) === 1);
      if (has1 && state.unlocks.andGate && (andMachine.slotA === null || andMachine.slotB === null)) {
        target = andMachine.slotA === null ? andMachine.inAPos : andMachine.inBPos;
      } else if (bot.stack.length >= 2 && state.unlocks.andGate) {
        target = andMachine.outPos;
      } else {
        target = new THREE.Vector3(spawners[1].pos.x + 1.0, 0, spawners[1].pos.z);
      }
    }

    if (target) {
      const dx = target.x - bot.pos.x;
      const dz = target.z - bot.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.45) {
        const step = Math.min(d, bot.speed * dt);
        bot.pos.x += (dx / d) * step;
        bot.pos.z += (dz / d) * step;
        bot.rotY = Math.atan2(dx, dz);
        bot.walkCycle += dt * 11;
        bot.char.legL.rotation.x = Math.sin(bot.walkCycle) * 0.65;
        bot.char.legR.rotation.x = -Math.sin(bot.walkCycle) * 0.65;
        bot.char.body.position.y = 0.72 + Math.abs(Math.sin(bot.walkCycle)) * 0.08;
      }
    }

    bot.char.root.position.copy(bot.pos);
    bot.char.root.rotation.y = bot.rotY;
    handleInteractions(bot, false, dt);
    updateWobbleStack(bot, dt);
  }

  /* =========================================================================
     MACHINE PROCESSING & POP-IN ANIMATIONS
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
        if (sp.timer >= sp.interval) {
          sp.timer = 0;
          pushOutputTray(sp.items, sp.kind, new THREE.Vector3(sp.pos.x - 0.5, 1.3, sp.pos.z - 0.5), sp.trayPos);
        }
      }
    });

    if (state.unlocks.notGate) {
      animatePopIn(notMachine.model, dt);
      if (notMachine.inQueue.length > 0 && notMachine.outItems.length < notMachine.maxOut) {
        notMachine.procTimer += dt;
        notMachine.model.piston.position.y = 1.85 - Math.sin(notMachine.procTimer * 10) * 0.22;
        if (notMachine.procTimer >= 0.48) {
          notMachine.procTimer = 0;
          notMachine.model.piston.position.y = 1.85;
          const inp = notMachine.inQueue.shift();
          const b = bitVal(inp);
          const outKind = b === 0 ? 'not1' : 'not0';
          pushOutputTray(notMachine.outItems, outKind, new THREE.Vector3(notMachine.pos.x, 1.4, notMachine.pos.z), notMachine.outPos);
          sfxGateOk();
          recordRule(b === 0 ? 'NOT_0' : 'NOT_1', new THREE.Vector3(notMachine.pos.x, 2.3, notMachine.pos.z), `NOT ${b} → ${b ? 0 : 1}`, '#34d399');
        }
      }
    }

    if (state.unlocks.andGate) {
      animatePopIn(andMachine.model, dt);
      if (andMachine.slotA !== null && andMachine.slotB !== null && andMachine.outItems.length < andMachine.maxOut) {
        andMachine.procTimer += dt;
        andMachine.model.piston.position.y = 1.85 - Math.sin(andMachine.procTimer * 9) * 0.28;
        if (andMachine.procTimer >= 0.55) {
          andMachine.procTimer = 0;
          andMachine.model.piston.position.y = 1.85;
          const a = andMachine.slotA;
          const b = andMachine.slotB;
          andMachine.slotA = null;
          andMachine.slotB = null;
          andMachine.labelA.sNode.textContent = 'Empty';
          andMachine.labelB.sNode.textContent = 'Empty';
          const res = a & b;
          pushOutputTray(andMachine.outItems, res ? 'and1' : 'and0', new THREE.Vector3(andMachine.pos.x, 1.4, andMachine.pos.z), andMachine.outPos);
          if (res) sfxGateOk(); else sfxGateZero();
          recordRule(`AND_${a}${b}`, new THREE.Vector3(andMachine.pos.x, 2.4, andMachine.pos.z), `${a} & ${b} = ${res}`, res ? '#fde047' : '#94a3b8');
        }
      }
    }

    if (state.unlocks.xorGate) {
      animatePopIn(xorMachine.model, dt);
      if (xorMachine.slotA !== null && xorMachine.slotB !== null && xorMachine.outItems.length < xorMachine.maxOut) {
        xorMachine.procTimer += dt;
        xorMachine.model.piston.position.y = 1.85 - Math.sin(xorMachine.procTimer * 9) * 0.28;
        if (xorMachine.procTimer >= 0.55) {
          xorMachine.procTimer = 0;
          xorMachine.model.piston.position.y = 1.85;
          const a = xorMachine.slotA;
          const b = xorMachine.slotB;
          xorMachine.slotA = null;
          xorMachine.slotB = null;
          xorMachine.labelA.sNode.textContent = 'Empty';
          xorMachine.labelB.sNode.textContent = 'Empty';
          const res = a ^ b;
          pushOutputTray(xorMachine.outItems, res ? 'xor1' : 'xor0', new THREE.Vector3(xorMachine.pos.x, 1.4, xorMachine.pos.z), xorMachine.outPos);
          if (res) sfxGateOk(); else sfxGateZero();
          recordRule(`XOR_${a}${b}`, new THREE.Vector3(xorMachine.pos.x, 2.4, xorMachine.pos.z), `${a} ^ ${b} = ${res}`, res ? '#e9d5ff' : '#94a3b8');
        }
      }
    }

    if (state.unlocks.ifBelt) {
      ifBeltTimer += dt;
      if (ifBeltTimer >= 1.55) {
        ifBeltTimer = 0;
        if (notMachine.inQueue.length < 3 && notMachine.outItems.length < notMachine.maxOut) {
          const fly0 = createBitMesh('0');
          launchFlyItem(fly0, new THREE.Vector3(spawners[0].pos.x, 0.5, spawners[0].pos.z), new THREE.Vector3(notMachine.pos.x, 1.1, notMachine.pos.z), 0.7, 0.6, () => {
            scene.remove(fly0);
            notMachine.inQueue.push('0');
          });
        }
        if (andMachine.slotA === null || andMachine.slotB === null) {
          const slotTarget = andMachine.slotA === null ? andMachine.inAPos : andMachine.inBPos;
          const useA = andMachine.slotA === null;
          const fly1 = createBitMesh('1');
          launchFlyItem(fly1, new THREE.Vector3(spawners[1].pos.x, 0.5, spawners[1].pos.z), new THREE.Vector3(slotTarget.x, 0.7, slotTarget.z), 0.75, 0.6, () => {
            scene.remove(fly1);
            if (useA && andMachine.slotA === null) {
              andMachine.slotA = 1;
              andMachine.labelA.sNode.textContent = 'Loaded: 1';
            } else if (!useA && andMachine.slotB === null) {
              andMachine.slotB = 1;
              andMachine.labelB.sNode.textContent = 'Loaded: 1';
            }
          });
        }
      }
    }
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

    let ix = joy.dx;
    let iy = joy.dy;
    if (keys.KeyW || keys.ArrowUp) iy -= 1;
    if (keys.KeyS || keys.ArrowDown) iy += 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;

    const mag = Math.hypot(ix, iy);
    if (mag > 0.05) {
      if (!state.hasMoved) {
        state.hasMoved = true;
        hintPillEl.classList.add('hidden');
      }
      const nx = ix / Math.max(1, mag);
      const ny = iy / Math.max(1, mag);
      const wx = (nx + ny) * 0.7071;
      const wz = (ny - nx) * 0.7071;

      player.pos.x = Math.max(-BOUNDS, Math.min(BOUNDS, player.pos.x + wx * state.speed * dt));
      player.pos.z = Math.max(-BOUNDS, Math.min(BOUNDS, player.pos.z + wz * state.speed * dt));

      const targetRot = Math.atan2(wx, wz);
      let diff = targetRot - player.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.rotY += diff * Math.min(1, dt * 14);

      player.walkCycle += dt * 13;
      player.char.legL.rotation.x = Math.sin(player.walkCycle) * 0.72;
      player.char.legR.rotation.x = -Math.sin(player.walkCycle) * 0.72;
      player.char.body.position.y = 0.72 + Math.abs(Math.sin(player.walkCycle)) * 0.09;
    } else {
      player.char.legL.rotation.x *= 0.82;
      player.char.legR.rotation.x *= 0.82;
      player.char.body.position.y += (0.72 - player.char.body.position.y) * 0.2;
    }

    player.char.root.position.copy(player.pos);
    player.char.root.rotation.y = player.rotY;

    const desiredCamX = player.pos.x * 0.62 + camOffset.x;
    const desiredCamZ = player.pos.z * 0.62 + camOffset.z;
    camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, dt * 5.5);
    camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, dt * 5.5);
    camera.lookAt(camera.position.x - camOffset.x, 0, camera.position.z - camOffset.z);

    handleInteractions(player, true, dt);
    updateWobbleStack(player, dt);
    updateMachines(dt);
    updateHelperBot(dt);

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
      if (!lbl.visible) {
        lbl.el.style.display = 'none';
        continue;
      }
      lbl.el.style.display = 'block';
      const sc = projectToScreen(lbl.pos);
      lbl.el.style.left = `${sc.x}px`;
      lbl.el.style.top = `${sc.y}px`;
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.t += dt;
      const p = ft.t / ft.dur;
      if (p >= 1) {
        ft.el.remove();
        floatingTexts.splice(i, 1);
        continue;
      }
      ft.pos.y += dt * 1.45;
      const sc = projectToScreen(ft.pos);
      ft.el.style.left = `${sc.x}px`;
      ft.el.style.top = `${sc.y}px`;
      ft.el.style.opacity = String(1 - p * p);
    }
  }

  spawners.forEach((sp) => {
    for (let i = 0; i < 2; i++) {
      const mesh = createBitMesh(sp.kind);
      const target = new THREE.Vector3(
        sp.trayPos.x + ((i % 2) - 0.5) * 0.68,
        0.32 + Math.floor(i / 2) * 0.46,
        sp.trayPos.z
      );
      mesh.position.copy(target);
      scene.add(mesh);
      sp.items.push({ kind: sp.kind, mesh, ready: true });
    }
  });

  updateHUD();
  updateGoal();
  if (animId) cancelAnimationFrame(animId);
  lastTime = performance.now();
  animId = requestAnimationFrame(tick);
})();
