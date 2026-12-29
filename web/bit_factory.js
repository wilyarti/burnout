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

  function sfxPickup(stackCount) {
    const base = 360 + Math.min(stackCount, 18) * 34;
    playTone(base, 0.08, 'triangle', 0.1, base * 1.24);
  }
  function sfxDrop() {
    playTone(300, 0.075, 'sine', 0.09, 210);
  }
  function sfxCoin(combo = 1) {
    const f = 820 + Math.min(combo, 8) * 75;
    playTone(f, 0.07, 'sine', 0.085, f * 1.38);
  }
  function sfxGateOk() {
    playTone(523.25, 0.085, 'triangle', 0.11);
    setTimeout(() => playTone(659.25, 0.1, 'triangle', 0.11), 50);
    setTimeout(() => playTone(783.99, 0.13, 'triangle', 0.12), 100);
  }
  function sfxGateZero() {
    playTone(220, 0.1, 'sawtooth', 0.055, 175);
  }
  function sfxUnlock() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.18, 'triangle', 0.13), i * 60);
    });
  }
  function sfxLevelUp() {
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.22, 'triangle', 0.14), i * 70);
    });
  }

  /* =========================================================================
     BINARY NUMBER & LOGIC CHIP TIERS (0/1 -> 2 -> 4 -> 8 -> 16 -> 255 BYTE)
     ========================================================================= */
  const BIT_DEF = {
    '0':     { label: '0',   sub: '0₂',     color: 0x38bdf8, text: '#e0f2fe', value: 2,   emissive: 0x0369a1, num: 0 },
    '1':     { label: '1',   sub: '1₂',     color: 0xf59e0b, text: '#fef3c7', value: 3,   emissive: 0xb45309, num: 1 },
    'not1':  { label: '1*',  sub: '!0',     color: 0x10b981, text: '#d1fae5', value: 8,   emissive: 0x047857, num: 1 },
    'not0':  { label: '0*',  sub: '!1',     color: 0x2dd4bf, text: '#ccfbf1', value: 8,   emissive: 0x0f766e, num: 0 },
    'and1':  { label: '1&',  sub: '1&1',    color: 0xfacc15, text: '#fef9c3', value: 22,  emissive: 0xa16207, num: 1 },
    'and0':  { label: '0&',  sub: '0',      color: 0x64748b, text: '#e2e8f0', value: 5,   emissive: 0x334155, num: 0 },
    'xor1':  { label: '1^',  sub: '1^0',    color: 0xc084fc, text: '#f3e8ff', value: 34,  emissive: 0x7e22ce, num: 1 },
    'xor0':  { label: '0^',  sub: '0',      color: 0x64748b, text: '#e2e8f0', value: 6,   emissive: 0x334155, num: 0 },
    'num2':  { label: '2',   sub: '10₂',    color: 0xf97316, text: '#ffedd5', value: 42,  emissive: 0xc2410c, num: 2 },
    'num4':  { label: '4',   sub: '100₂',   color: 0xec4899, text: '#fce7f3', value: 95,  emissive: 0xbe185d, num: 4 },
    'num8':  { label: '8',   sub: '1000₂',  color: 0x8b5cf6, text: '#ede9fe', value: 210, emissive: 0x6d28d9, num: 8 },
    'num16': { label: '16',  sub: '10000₂', color: 0x06b6d4, text: '#cffafe', value: 440, emissive: 0x0e7490, num: 16 },
    'byte':  { label: '255', sub: '0xFF',   color: 0xfde047, text: '#422006', value: 980, emissive: 0xeab308, num: 255 },
  };

  function bitVal(kind) { return BIT_DEF[kind].num & 1; }
  function isShiftable(kind) { return kind === 'num2' || kind === 'num4' || kind === 'num8'; }
  function isByteInput(kind) { return kind === 'num4' || kind === 'num8' || kind === 'num16'; }

  /* =========================================================================
     FACTORY LEVELS (Multi-Tier Progression)
     ========================================================================= */
  const LEVELS = [
    { lv: 1, name: 'BIT SHED',      req: 0,    mult: 1.0 },
    { lv: 2, name: 'GATE LAB',      req: 120,  mult: 1.25 },
    { lv: 3, name: 'BINARY MILL',   req: 550,  mult: 1.5 },
    { lv: 4, name: 'SHIFT PLANT',   req: 1800, mult: 2.0 },
    { lv: 5, name: 'BYTE MEGACORP', req: 5000, mult: 3.0 },
  ];

  /* =========================================================================
     THREE.JS SCENE & ISOMETRIC CAMERA
     ========================================================================= */
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x162033);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x162033, 44, 82);

  let frustumSize = 20;
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 140);
  const camOffset = new THREE.Vector3(18, 20, 18);
  camera.position.copy(camOffset);
  camera.lookAt(0, 0, 0);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / Math.max(h, 1);
    frustumSize = w < 640 ? 24 : 19.5;
    camera.left = (-frustumSize * aspect) / 2;
    camera.right = (frustumSize * aspect) / 2;
    camera.top = frustumSize / 2;
    camera.bottom = -frustumSize / 2;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 0.82);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.96);
  dirLight.position.set(16, 30, 14);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  const sd = 24;
  dirLight.shadow.camera.left = -sd;
  dirLight.shadow.camera.right = sd;
  dirLight.shadow.camera.top = sd;
  dirLight.shadow.camera.bottom = -sd;
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 75;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);

  /* =========================================================================
     PROCEDURAL TEXTURES (Bit Cubes + Factory Floor)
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
    const fontSize = def.label.length >= 3 ? 46 : def.label.length === 2 ? 56 : 64;
    g.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(def.label, 64, 56);

    g.fillStyle = kind === 'byte' ? 'rgba(66,32,6,0.75)' : 'rgba(255,255,255,0.82)';
    g.font = '800 20px ui-monospace, monospace';
    g.fillText(def.sub, 64, 102);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: kind === 'byte' ? 0.18 : 0.34,
      metalness: kind === 'byte' ? 0.45 : 0.1,
      emissive: new THREE.Color(def.emissive),
      emissiveIntensity: kind === 'byte' ? 0.28 : 0.18,
    });
    bitTextureCache[kind] = mat;
    return mat;
  }

  function makeFloorTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#243247';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 253, 253);
    g.fillStyle = 'rgba(255,255,255,0.025)';
    g.fillRect(10, 10, 236, 236);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    return tex;
  }

  /* =========================================================================
     EXPANDED FACTORY PLATFORM (Multi-Zone Tabletop)
     ========================================================================= */
  const BOUNDS = 14.5;
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(32, 1.4, 32),
    new THREE.MeshStandardMaterial({ map: makeFloorTexture(), roughness: 0.85 })
  );
  floor.position.y = -0.7;
  floor.receiveShadow = true;
  scene.add(floor);

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 });
  [
    [32.5, 0.4, 0.4, 0, 0.14, -16.0],
    [32.5, 0.4, 0.4, 0, 0.14,  16.0],
    [0.4, 0.4, 32.5, -16.0, 0.14, 0],
    [0.4, 0.4, 32.5,  16.0, 0.14, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rimMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
  });

  function addZoneStrip(x, z, w, d, col) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.08 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.01, z);
    scene.add(m);
  }
  addZoneStrip(-7.5, 2.5, 7.5, 13.0, 0x38bdf8);
  addZoneStrip(1.5, -1.5, 9.5, 12.0, 0xf59e0b);
  addZoneStrip(9.8, -5.5, 8.5, 13.5, 0xc084fc);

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
     UPGRADED ARTICULATED ROBOT BUILDER
     ========================================================================= */
  function createRobot(opts) {
    const {
      bodyColor = 0x3b82f6,
      trimColor = 0x1d4ed8,
      eyeColor = 0x38bdf8,
      antennaColor = 0xfacc15,
      scale = 1,
      hat = false,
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
    const armLMesh = new THREE.Mesh(armGeo, armMat);
    armLMesh.position.y = -0.18;
    armLMesh.castShadow = true;
    const handL = new THREE.Mesh(handGeo, handMat);
    handL.position.y = -0.44;
    armL.add(armLMesh, handL);

    const armR = new THREE.Group();
    armR.position.set(0.52, 0.16, 0);
    const armRMesh = new THREE.Mesh(armGeo, armMat);
    armRMesh.position.y = -0.18;
    armRMesh.castShadow = true;
    const handR = new THREE.Mesh(handGeo, handMat);
    handR.position.y = -0.44;
    armR.add(armRMesh, handR);
    torsoGroup.add(armL, armR);

    const legGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.36, 10);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
    const footGeo = new THREE.BoxGeometry(0.24, 0.14, 0.34);
    const footMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.35 });

    const legL = new THREE.Group();
    legL.position.set(-0.21, 0.38, 0);
    const lMesh = new THREE.Mesh(legGeo, legMat);
    lMesh.position.y = -0.16;
    const fL = new THREE.Mesh(footGeo, footMat);
    fL.position.set(0, -0.32, 0.05);
    fL.castShadow = true;
    legL.add(lMesh, fL);

    const legR = new THREE.Group();
    legR.position.set(0.21, 0.38, 0);
    const rMesh = new THREE.Mesh(legGeo, legMat);
    rMesh.position.y = -0.16;
    const fR = new THREE.Mesh(footGeo, footMat);
    fR.position.set(0, -0.32, 0.05);
    fR.castShadow = true;
    legR.add(rMesh, fR);

    root.add(legL, legR);
    root.scale.setScalar(scale);
    scene.add(root);

    return {
      root, torsoGroup, headGroup, eyeL, eyeR, antOrb, armL, armR, legL, legR,
      blinkTimer: 1.5 + Math.random() * 2.5,
    };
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
     PAD / RING & MACHINE MODELS
     ========================================================================= */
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

  function createProgressRing(x, z, radius) {
    const g = new THREE.Group();
    g.position.set(x, 0.07, z);
    const bg = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.22, radius, 32),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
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

    scene.add(g);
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
    scene.add(g);
    return { group: g, piston, popTime: 0 };
  }

  function createShipDockModel(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.32, 2.8),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45 })
    );
    deck.position.y = 0.16;
    deck.receiveShadow = true;
    deck.castShadow = true;
    g.add(deck);

    const archL = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 2.1, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32 })
    );
    archL.position.set(-1.6, 1.2, -1.1);
    archL.castShadow = true;
    const archR = archL.clone();
    archR.position.x = 1.6;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(3.52, 0.36, 0.44),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.28, roughness: 0.28 })
    );
    bar.position.set(0, 2.22, -1.1);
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
      new THREE.BoxGeometry(0.76, 0.12, len),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
    );
    belt.receiveShadow = true;
    g.add(belt);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.14, len - 0.2),
      new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.45 })
    );
    g.add(stripe);
    g.position.set((fromPos.x + toPos.x) / 2, 0.08, (fromPos.z + toPos.z) / 2);
    g.rotation.y = Math.atan2(dx, dz);
    g.visible = false;
    scene.add(g);
    return g;
  }

  /* =========================================================================
     FLYING ITEMS & WORLD LABELS
     ========================================================================= */
  const flyItems = [];
  function launchFlyItem(mesh, startPos, targetPos, duration, arcHeight, onDone) {
    scene.add(mesh);
    flyItems.push({
      mesh, start: startPos.clone(), end: targetPos.clone(),
      t: 0, dur: duration, arc: arcHeight, onDone,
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
    floatingTexts.push({ el, pos: worldPos.clone(), t: 0, dur: 1.18 });
  }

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
     CODEX RULES (14 REAL LOGIC & BINARY ARITHMETIC DISCOVERIES)
     ========================================================================= */
  const LOGIC_RULES = [
    { id: 'NOT_0',   gate: 'NOT (!A)',        expr: '!0 = 1' },
    { id: 'NOT_1',   gate: 'NOT (!A)',        expr: '!1 = 0' },
    { id: 'AND_00',  gate: 'AND (A&B)',       expr: '0 & 0 = 0' },
    { id: 'AND_01',  gate: 'AND (A&B)',       expr: '0 & 1 = 0' },
    { id: 'AND_10',  gate: 'AND (A&B)',       expr: '1 & 0 = 0' },
    { id: 'AND_11',  gate: 'AND (A&B)',       expr: '1 & 1 = 1' },
    { id: 'XOR_01',  gate: 'XOR (A^B)',       expr: '0 ^ 1 = 1' },
    { id: 'XOR_10',  gate: 'XOR (A^B)',       expr: '1 ^ 0 = 1' },
    { id: 'XOR_11',  gate: 'XOR (A^B)',       expr: '1 ^ 1 = 0' },
    { id: 'ADD_11',  gate: 'BINARY NUMBERS',  expr: '1 + 1 = 2 (10₂)' },
    { id: 'SHL_2',   gate: 'BINARY NUMBERS',  expr: '2 << 1 = 4 (100₂)' },
    { id: 'SHL_4',   gate: 'BINARY NUMBERS',  expr: '4 << 1 = 8 (1000₂)' },
    { id: 'SHL_8',   gate: 'BINARY NUMBERS',  expr: '8 << 1 = 16 (10000₂)' },
    { id: 'BYTE_FF', gate: 'BINARY NUMBERS',  expr: 'PACK BYTE = 255 (0xFF)' },
  ];

  /* =========================================================================
     GAME STATE
     ========================================================================= */
  const state = {
    cash: 15,
    totalEarned: 0,
    levelIdx: 0,
    capacity: 6,
    speed: 7.8,
    upgradeLv: 1,
    spawnerLv: 1,
    hasMoved: false,
    discovered: new Set(),
    botMode: 'auto',
    comboCount: 0,
    comboTimer: 0,
    unlocks: {
      notGate: false,
      andGate: false,
      adder: false,
      xorGate: false,
      shifter: false,
      bytePacker: false,
      botShip: false,
      botFeed: false,
      botShift: false,
      ifBelt: false,
    },
  };

  function currentLevel() { return LEVELS[state.levelIdx]; }

  const player = {
    char: createRobot({ bodyColor: 0x3b82f6, trimColor: 0x1d4ed8, eyeColor: 0x38bdf8, antennaColor: 0xfacc15, scale: 1.05 }),
    pos: new THREE.Vector3(-3.0, 0, 5.2),
    rotY: 0,
    walkCycle: 0,
    stack: [],
    pickupCooldown: 0,
    dropCooldown: 0,
    drainCooldown: 0,
  };
  player.char.root.position.copy(player.pos);

  const bots = [
    {
      id: 'botShip',
      role: 'ship',
      active: false,
      char: createRobot({ bodyColor: 0x10b981, trimColor: 0x047857, eyeColor: 0xa7f3d0, antennaColor: 0xfacc15, scale: 0.88, hat: true }),
      pos: new THREE.Vector3(6.2, 0, 7.2),
      rotY: 0, walkCycle: 0, stack: [], capacity: 5, speed: 6.4, cooldown: 0,
    },
    {
      id: 'botFeed',
      role: 'feed',
      active: false,
      char: createRobot({ bodyColor: 0xf97316, trimColor: 0xc2410c, eyeColor: 0xfef08a, antennaColor: 0x38bdf8, scale: 0.88, hat: true }),
      pos: new THREE.Vector3(-7.6, 0, -5.8),
      rotY: 0, walkCycle: 0, stack: [], capacity: 5, speed: 6.8, cooldown: 0,
    },
    {
      id: 'botShift',
      role: 'shift',
      active: false,
      char: createRobot({ bodyColor: 0xa855f7, trimColor: 0x6b21a8, eyeColor: 0xf0abfc, antennaColor: 0xfde047, scale: 0.92, hat: true }),
      pos: new THREE.Vector3(10.6, 0, 4.6),
      rotY: 0, walkCycle: 0, stack: [], capacity: 6, speed: 7.4, cooldown: 0,
    },
  ];
  bots.forEach((b) => {
    b.char.root.visible = false;
    b.char.root.position.copy(b.pos);
  });

  /* =========================================================================
     STATIONS
     ========================================================================= */
  const spawners = [
    {
      kind: '0',
      pos: new THREE.Vector3(-8.2, 0, 5.2),
      trayPos: new THREE.Vector3(-7.1, 0.35, 5.2),
      items: [], maxItems: 6, timer: 0, baseInterval: 0.95,
    },
    {
      kind: '1',
      pos: new THREE.Vector3(-8.2, 0, -0.4),
      trayPos: new THREE.Vector3(-7.1, 0.35, -0.4),
      items: [], maxItems: 6, timer: 0, baseInterval: 0.95,
    },
  ];
  spawners.forEach((sp) => {
    createSpawnerModel(sp.pos.x, sp.pos.z, sp.kind);
    createFloorPad(sp.pos.x + 1.1, sp.pos.z, 1.5, 0x1e293b, BIT_DEF[sp.kind].color);
    createWorldLabel(new THREE.Vector3(sp.pos.x, 1.75, sp.pos.z), `BIT ${sp.kind}`, `Spawn ${sp.kind}`);
  });

  const shipDock = { pos: new THREE.Vector3(-0.2, 0, 9.8), radius: 2.25 };
  createShipDockModel(shipDock.pos.x, shipDock.pos.z);
  createFloorPad(shipDock.pos.x, shipDock.pos.z - 0.7, 2.0, 0x0f766e, 0x34d399);
  createWorldLabel(new THREE.Vector3(shipDock.pos.x, 2.6, shipDock.pos.z - 1.1), 'SHIP & SELL', 'Drop bits & numbers for $');

  const notMachine = {
    pos: new THREE.Vector3(-0.6, 0, 2.4),
    inPos: new THREE.Vector3(-2.3, 0, 2.4),
    outPos: new THREE.Vector3(1.1, 0, 2.4),
    inQueue: [], outItems: [], maxOut: 6, procTimer: 0,
    model: createGateMachineModel(-0.6, 2.4, 0x0d9488, 0x2dd4bf, false),
    label: createWorldLabel(new THREE.Vector3(-0.6, 2.45, 2.4), 'NOT GATE (!A)', 'Flips 0↔1 · $8', false),
  };
  notMachine.label.visible = false;

  const andMachine = {
    pos: new THREE.Vector3(-0.6, 0, -3.4),
    inAPos: new THREE.Vector3(-2.0, 0, -1.5),
    inBPos: new THREE.Vector3(0.8, 0, -1.5),
    outPos: new THREE.Vector3(2.1, 0, -3.4),
    slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
    model: createGateMachineModel(-0.6, -3.4, 0xd97706, 0xfacc15, true),
    label: createWorldLabel(new THREE.Vector3(-0.6, 2.55, -3.4), 'AND PRESS (A&B)', '1+1 → $22 Gold', false),
    labelA: createWorldLabel(new THREE.Vector3(-2.0, 0.9, -1.5), 'IN A', 'Empty', false),
    labelB: createWorldLabel(new THREE.Vector3(0.8, 0.9, -1.5), 'IN B', 'Empty', false),
  };
  andMachine.label.visible = false;
  andMachine.labelA.visible = false;
  andMachine.labelB.visible = false;

  const adderMachine = {
    pos: new THREE.Vector3(-0.6, 0, -9.8),
    inAPos: new THREE.Vector3(-2.0, 0, -7.8),
    inBPos: new THREE.Vector3(0.8, 0, -7.8),
    outPos: new THREE.Vector3(2.3, 0, -9.8),
    slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
    model: createGateMachineModel(-0.6, -9.8, 0xea580c, 0xfb923c, true),
    label: createWorldLabel(new THREE.Vector3(-0.6, 2.55, -9.8), 'BINARY ADDER (+)', '1 + 1 → 2 (10₂) · $42', false),
    labelA: createWorldLabel(new THREE.Vector3(-2.0, 0.9, -7.8), 'ADD A', 'Empty', false),
    labelB: createWorldLabel(new THREE.Vector3(0.8, 0.9, -7.8), 'ADD B', 'Empty', false),
  };
  adderMachine.label.visible = false;
  adderMachine.labelA.visible = false;
  adderMachine.labelB.visible = false;

  const xorMachine = {
    pos: new THREE.Vector3(6.6, 0, 1.2),
    inAPos: new THREE.Vector3(5.3, 0, 3.1),
    inBPos: new THREE.Vector3(7.9, 0, 3.1),
    outPos: new THREE.Vector3(6.6, 0, -1.2),
    slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
    model: createGateMachineModel(6.6, 1.2, 0x7e22ce, 0xc084fc, true),
    label: createWorldLabel(new THREE.Vector3(6.6, 2.55, 1.2), 'XOR FORGE (A^B)', '1+0 → $34 Neon', false),
    labelA: createWorldLabel(new THREE.Vector3(5.3, 0.9, 3.1), 'IN A', 'Empty', false),
    labelB: createWorldLabel(new THREE.Vector3(7.9, 0.9, 3.1), 'IN B', 'Empty', false),
  };
  xorMachine.label.visible = false;
  xorMachine.labelA.visible = false;
  xorMachine.labelB.visible = false;

  const shiftMachine = {
    pos: new THREE.Vector3(8.6, 0, -6.4),
    inPos: new THREE.Vector3(6.8, 0, -6.4),
    outPos: new THREE.Vector3(10.5, 0, -6.4),
    inQueue: [], outItems: [], maxOut: 6, procTimer: 0,
    model: createGateMachineModel(8.6, -6.4, 0xdb2777, 0xf472b6, false),
    label: createWorldLabel(new THREE.Vector3(8.6, 2.55, -6.4), 'BIT SHIFTER (<< 1)', '2→4→8→16 ($440!)', false),
  };
  shiftMachine.label.visible = false;

  const byteMachine = {
    pos: new THREE.Vector3(9.4, 0, -11.4),
    inAPos: new THREE.Vector3(8.0, 0, -9.5),
    inBPos: new THREE.Vector3(10.8, 0, -9.5),
    outPos: new THREE.Vector3(12.2, 0, -11.4),
    slotA: null, slotB: null, outItems: [], maxOut: 6, procTimer: 0,
    model: createGateMachineModel(9.4, -11.4, 0xca8a04, 0xfde047, true),
    label: createWorldLabel(new THREE.Vector3(9.4, 2.6, -11.4), 'BYTE PACKER (0xFF)', '2× High Nums → $980!', false),
    labelA: createWorldLabel(new THREE.Vector3(8.0, 0.9, -9.5), 'HI A', '4/8/16', false),
    labelB: createWorldLabel(new THREE.Vector3(10.8, 0.9, -9.5), 'HI B', '4/8/16', false),
  };
  byteMachine.label.visible = false;
  byteMachine.labelA.visible = false;
  byteMachine.labelB.visible = false;

  const ifBelt1 = createBeltVisual(spawners[0].pos, notMachine.inPos, 0x38bdf8);
  const ifBelt2 = createBeltVisual(spawners[1].pos, adderMachine.inAPos, 0xf97316);
  let ifBeltTimer = 0;

  /* =========================================================================
     UNLOCK PADS
     ========================================================================= */
  const unlockPads = [
    { id: 'notGate',    title: 'UNLOCK NOT GATE',     pos: new THREE.Vector3(-0.6, 0, 2.4),   radius: 1.55, cost: 15,  paid: 0, done: false, visible: true,  onUnlock: () => activateNotGate() },
    { id: 'upgrade',    title: 'SPEED & STACK +',     pos: new THREE.Vector3(-7.6, 0, 9.6),   radius: 1.45, cost: 35,  paid: 0, done: false, visible: true,  repeatable: true, onUnlock: () => applyUpgrade() },
    { id: 'spawnerUp',  title: 'TURBO SPAWNERS',      pos: new THREE.Vector3(-11.2, 0, 2.4),  radius: 1.4,  cost: 55,  paid: 0, done: false, visible: false, repeatable: true, onUnlock: () => applySpawnerUpgrade() },
    { id: 'andGate',    title: 'UNLOCK AND PRESS',    pos: new THREE.Vector3(-0.6, 0, -3.4),  radius: 1.65, cost: 45,  paid: 0, done: false, visible: false, onUnlock: () => activateAndGate() },
    { id: 'botShip',    title: 'HIRE SHIPPER BOT',    pos: new THREE.Vector3(6.2, 0, 7.2),    radius: 1.55, cost: 85,  paid: 0, done: false, visible: false, onUnlock: () => activateBot('botShip', 'SHIPPER BOT ONLINE!') },
    { id: 'adder',      title: 'UNLOCK BINARY ADDER', pos: new THREE.Vector3(-0.6, 0, -9.8),  radius: 1.65, cost: 120, paid: 0, done: false, visible: false, onUnlock: () => activateAdder() },
    { id: 'xorGate',    title: 'UNLOCK XOR FORGE',    pos: new THREE.Vector3(6.6, 0, 1.2),    radius: 1.65, cost: 140, paid: 0, done: false, visible: false, onUnlock: () => activateXorGate() },
    { id: 'botFeed',    title: 'HIRE FEEDER BOT',     pos: new THREE.Vector3(-7.6, 0, -5.8),  radius: 1.55, cost: 190, paid: 0, done: false, visible: false, onUnlock: () => activateBot('botFeed', 'FEEDER BOT ONLINE!') },
    { id: 'shifter',    title: 'UNLOCK BIT SHIFTER',  pos: new THREE.Vector3(8.6, 0, -6.4),   radius: 1.65, cost: 240, paid: 0, done: false, visible: false, onUnlock: () => activateShifter() },
    { id: 'botShift',   title: 'HIRE SHIFTER BOT',    pos: new THREE.Vector3(10.6, 0, 4.6),   radius: 1.55, cost: 360, paid: 0, done: false, visible: false, onUnlock: () => activateBot('botShift', 'TURBO SHIFTER BOT!') },
    { id: 'ifBelt',     title: 'IF AUTO-BELTS',       pos: new THREE.Vector3(-4.8, 0, -3.4),  radius: 1.45, cost: 420, paid: 0, done: false, visible: false, onUnlock: () => activateIfBelt() },
    { id: 'bytePacker', title: 'UNLOCK BYTE PACKER',  pos: new THREE.Vector3(9.4, 0, -11.4),  radius: 1.75, cost: 600, paid: 0, done: false, visible: false, onUnlock: () => activateBytePacker() },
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
    createFloorPad(notMachine.inPos.x, notMachine.inPos.z, 1.1, 0x1e293b, 0x38bdf8);
    createFloorPad(notMachine.outPos.x, notMachine.outPos.z, 1.1, 0x064e3b, 0x10b981);
    notMachine.label.visible = true;
    showPadById('andGate');
    showPadById('spawnerUp');
    showPadById('botShip');
    spawnFloatText(new THREE.Vector3(notMachine.pos.x, 2.2, notMachine.pos.z), 'NOT GATE READY!', '#34d399');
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
    showPadById('adder');
    showPadById('xorGate');
    spawnFloatText(new THREE.Vector3(andMachine.pos.x, 2.3, andMachine.pos.z), 'AND PRESS READY!', '#fde047');
    updateGoal();
  }

  function activateAdder() {
    state.unlocks.adder = true;
    adderMachine.model.group.visible = true;
    adderMachine.model.popTime = 0.001;
    createFloorPad(adderMachine.inAPos.x, adderMachine.inAPos.z, 1.05, 0x1e293b, 0xf97316);
    createFloorPad(adderMachine.inBPos.x, adderMachine.inBPos.z, 1.05, 0x1e293b, 0xf97316);
    createFloorPad(adderMachine.outPos.x, adderMachine.outPos.z, 1.15, 0x7c2d12, 0xfb923c);
    adderMachine.label.visible = true;
    adderMachine.labelA.visible = true;
    adderMachine.labelB.visible = true;
    showPadById('shifter');
    showPadById('botFeed');
    spawnFloatText(new THREE.Vector3(adderMachine.pos.x, 2.4, adderMachine.pos.z), '1 + 1 = 2 (10₂) ADDER!', '#fb923c');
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
    showPadById('botShift');
    spawnFloatText(new THREE.Vector3(xorMachine.pos.x, 2.3, xorMachine.pos.z), 'XOR FORGE READY!', '#e9d5ff');
    updateGoal();
  }

  function activateShifter() {
    state.unlocks.shifter = true;
    shiftMachine.model.group.visible = true;
    shiftMachine.model.popTime = 0.001;
    createFloorPad(shiftMachine.inPos.x, shiftMachine.inPos.z, 1.15, 0x1e293b, 0xec4899);
    createFloorPad(shiftMachine.outPos.x, shiftMachine.outPos.z, 1.15, 0x831843, 0xf472b6);
    shiftMachine.label.visible = true;
    showPadById('bytePacker');
    showPadById('ifBelt');
    spawnFloatText(new THREE.Vector3(shiftMachine.pos.x, 2.4, shiftMachine.pos.z), '<< 1 DOUBLER ONLINE!', '#f472b6');
    updateGoal();
  }

  function activateBytePacker() {
    state.unlocks.bytePacker = true;
    byteMachine.model.group.visible = true;
    byteMachine.model.popTime = 0.001;
    createFloorPad(byteMachine.inAPos.x, byteMachine.inAPos.z, 1.1, 0x1e293b, 0xfde047);
    createFloorPad(byteMachine.inBPos.x, byteMachine.inBPos.z, 1.1, 0x1e293b, 0xfde047);
    createFloorPad(byteMachine.outPos.x, byteMachine.outPos.z, 1.2, 0x713f12, 0xfef08a);
    byteMachine.label.visible = true;
    byteMachine.labelA.visible = true;
    byteMachine.labelB.visible = true;
    spawnFloatText(new THREE.Vector3(byteMachine.pos.x, 2.5, byteMachine.pos.z), '0xFF BYTE PACKER!', '#fde047');
    updateGoal();
  }

  function activateBot(botId, msg) {
    state.unlocks[botId] = true;
    const b = bots.find((x) => x.id === botId);
    if (b) {
      b.active = true;
      b.char.root.visible = true;
      spawnFloatText(new THREE.Vector3(b.pos.x, 2.2, b.pos.z), msg, '#7dd3fc');
    }
    const activeCount = bots.filter((x) => x.active).length;
    document.getElementById('bot-count').textContent = String(activeCount);
    document.getElementById('bot-bar').classList.add('visible');
    updateGoal();
  }

  function activateIfBelt() {
    state.unlocks.ifBelt = true;
    ifBelt1.visible = true;
    ifBelt2.visible = true;
    spawnFloatText(new THREE.Vector3(-4.8, 1.9, -3.4), 'IF AUTO-BELTS ACTIVE!', '#38bdf8');
    updateGoal();
  }

  function applyUpgrade() {
    const pad = unlockPads.find((u) => u.id === 'upgrade');
    state.upgradeLv += 1;
    state.capacity += 4;
    state.speed += 0.75;
    spawnFloatText(new THREE.Vector3(pad.pos.x, 2.0, pad.pos.z), `LV ${state.upgradeLv}: CARRY ${state.capacity}!`, '#38bdf8');
    if (state.upgradeLv >= 6) {
      pad.done = true;
      setPadVisibility(pad, false);
    } else {
      pad.done = false;
      pad.paid = 0;
      pad.cost = Math.round(pad.cost * 1.85);
      pad.ring.setProgress(0);
      pad.label.sNode.textContent = `$${pad.cost}`;
    }
    updateHUD();
  }

  function applySpawnerUpgrade() {
    const pad = unlockPads.find((u) => u.id === 'spawnerUp');
    state.spawnerLv += 1;
    spawners.forEach((sp) => {
      sp.maxItems = Math.min(12, sp.maxItems + 2);
      sp.baseInterval = Math.max(0.28, sp.baseInterval * 0.72);
    });
    spawnFloatText(new THREE.Vector3(pad.pos.x, 2.0, pad.pos.z), `SPAWNERS LV ${state.spawnerLv}!`, '#facc15');
    if (state.spawnerLv >= 5) {
      pad.done = true;
      setPadVisibility(pad, false);
    } else {
      pad.done = false;
      pad.paid = 0;
      pad.cost = Math.round(pad.cost * 1.95);
      pad.ring.setProgress(0);
      pad.label.sNode.textContent = `$${pad.cost}`;
    }
  }

  /* =========================================================================
     HUD, LEVELING & CODEX MODAL
     ========================================================================= */
  const cashEl = document.getElementById('cash-val');
  const stackEl = document.getElementById('stack-val');
  const logCountEl = document.getElementById('log-count');
  const goalTextEl = document.getElementById('goal-text');
  const hintPillEl = document.getElementById('hint-pill');
  const levelBadgeEl = document.getElementById('level-badge');
  const levelNameEl = document.getElementById('level-name');
  const multValEl = document.getElementById('mult-val');
  const xpBarFillEl = document.getElementById('xp-bar-fill');
  const comboPillEl = document.getElementById('combo-pill');

  function addCash(rawAmount, worldPos) {
    state.comboCount = Math.min(10, state.comboCount + 1);
    state.comboTimer = 2.1;
    const comboMult = 1 + (state.comboCount >= 3 ? (state.comboCount - 2) * 0.1 : 0);
    const earned = Math.max(1, Math.round(rawAmount * currentLevel().mult * comboMult));
    state.cash += earned;
    state.totalEarned += earned;
    sfxCoin(state.comboCount);
    spawnFloatText(worldPos, `+$${earned}`, comboMult > 1.2 ? '#fb923c' : '#fde047');

    while (state.levelIdx + 1 < LEVELS.length && state.totalEarned >= LEVELS[state.levelIdx + 1].req) {
      state.levelIdx += 1;
      const lvl = currentLevel();
      sfxLevelUp();
      spawnFloatText(new THREE.Vector3(player.pos.x, 2.8, player.pos.z), `LEVEL UP! ${lvl.name} (×${lvl.mult})`, '#34d399');
    }
    updateHUD();
  }

  function updateHUD() {
    cashEl.textContent = Math.floor(state.cash).toLocaleString();
    stackEl.textContent = `${player.stack.length} / ${state.capacity}`;
    logCountEl.textContent = `${state.discovered.size}/${LOGIC_RULES.length}`;

    const lvl = currentLevel();
    levelBadgeEl.textContent = `LV ${lvl.lv}`;
    levelNameEl.textContent = lvl.name;
    multValEl.textContent = `×${lvl.mult.toFixed(lvl.mult % 1 === 0 ? 1 : 2)}`;

    const nextLvl = LEVELS[state.levelIdx + 1];
    if (nextLvl) {
      const pct = Math.max(0, Math.min(100, ((state.totalEarned - lvl.req) / (nextLvl.req - lvl.req)) * 100));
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
    if (!state.unlocks.notGate) {
      goalTextEl.textContent = 'Grab 0s/1s, ship them at the green dock, then unlock NOT Gate ($15)';
    } else if (!state.unlocks.andGate) {
      goalTextEl.textContent = 'Flip bits in NOT Gate ($8), then unlock AND Press ($45) or Shipper Bot ($85)';
    } else if (!state.unlocks.adder) {
      goalTextEl.textContent = 'Unlock Binary Adder ($120) to combine 1 + 1 into 2 (10₂)!';
    } else if (!state.unlocks.shifter) {
      goalTextEl.textContent = 'Unlock Bit Shifter << 1 ($240) to double 2 → 4 → 8 → 16!';
    } else if (!state.unlocks.bytePacker) {
      goalTextEl.textContent = 'Run 2s through Bit Shifter, hire robots, & unlock Byte Packer ($600)!';
    } else {
      goalTextEl.textContent = `Megacorp running! Fill Codex (${state.discovered.size}/${LOGIC_RULES.length}) & hit LV 5!`;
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
    const groups = ['NOT (!A)', 'AND (A&B)', 'XOR (A^B)', 'BINARY NUMBERS'];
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
     UI LISTENERS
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
     INPUT: VIRTUAL JOYSTICK + WASD
     ========================================================================= */
  const keys = {};
  window.addEventListener('keydown', (e) => { keys[e.code] = true; ensureAudio(); });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  const joyBase = document.getElementById('joy-base');
  const joyKnob = document.getElementById('joy-knob');
  const joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, maxR: 42 };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#hud-top, #bot-bar, #modal-backdrop')) return;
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
     WOBBLING STACK HELPERS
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
    launchFlyItem(flyMesh, fromWorldPos, dest, 0.21, 1.5, () => {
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

  function updateWobbleStack(actor, dt) {
    const baseBackX = actor.pos.x - Math.sin(actor.rotY) * 0.68;
    const baseBackZ = actor.pos.z - Math.cos(actor.rotY) * 0.68;
    let prevX = baseBackX;
    let prevZ = baseBackZ;

    for (let i = 0; i < actor.stack.length; i++) {
      const it = actor.stack[i];
      const followSpeed = Math.max(7.5, 22 - i * 0.85);
      const alpha = 1 - Math.exp(-followSpeed * dt);
      it.x += (prevX - it.x) * alpha;
      it.z += (prevZ - it.z) * alpha;
      it.mesh.position.set(it.x, 1.05 + i * 0.47, it.z);
      it.mesh.rotation.y = actor.rotY;
      it.mesh.rotation.z = (prevX - it.x) * -0.45;
      it.mesh.rotation.x = (prevZ - it.z) * 0.45;
      prevX = it.x;
      prevZ = it.z;
    }
  }

  function pushOutputTray(arr, kind, originPos, trayPos) {
    const mesh = createBitMesh(kind);
    const idx = arr.length;
    const target = new THREE.Vector3(
      trayPos.x + ((idx % 2) - 0.5) * 0.72,
      0.34 + Math.floor(idx / 2) * 0.48,
      trayPos.z
    );
    const entry = { kind, mesh, ready: false };
    arr.push(entry);
    launchFlyItem(mesh, originPos, target, 0.26, 1.7, () => {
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
     INTERACTIONS
     ========================================================================= */
  function dist2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  function tryDualMachine(machine, actor, isPlayer, canDrop, canPick, cap, filterFn) {
    if (canDrop && actor.stack.length > 0) {
      if (machine.slotA === null && dist2D(actor.pos, machine.inAPos) < 1.3) {
        const popped = popFromStack(actor, filterFn);
        if (popped) {
          machine.slotA = popped.kind;
          machine.labelA.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`;
          const fly = createBitMesh(popped.kind);
          launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(machine.inAPos.x, 0.8, machine.inAPos.z), 0.2, 1.2, () => scene.remove(fly));
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.2; } else actor.cooldown = 0.22;
          return true;
        }
      } else if (machine.slotB === null && dist2D(actor.pos, machine.inBPos) < 1.3) {
        const popped = popFromStack(actor, filterFn);
        if (popped) {
          machine.slotB = popped.kind;
          machine.labelB.sNode.textContent = `Loaded: ${BIT_DEF[popped.kind].label}`;
          const fly = createBitMesh(popped.kind);
          launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(machine.inBPos.x, 0.8, machine.inBPos.z), 0.2, 1.2, () => scene.remove(fly));
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.2; } else actor.cooldown = 0.22;
          return true;
        }
      }
    }
    if (canPick && actor.stack.length < cap && machine.outItems.length > 0 && dist2D(actor.pos, machine.outPos) < 1.5) {
      if (takeOutputTray(machine.outItems, actor)) {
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

    if (canDrop && actor.stack.length > 0 && dist2D(actor.pos, { x: shipDock.pos.x, z: shipDock.pos.z - 0.7 }) < 2.25) {
      const popped = popFromStack(actor);
      if (popped) {
        const val = BIT_DEF[popped.kind].value;
        const fly = createBitMesh(popped.kind);
        launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(shipDock.pos.x, 0.7, shipDock.pos.z), 0.22, 1.8, () => {
          scene.remove(fly);
          addCash(val, new THREE.Vector3(shipDock.pos.x, 1.9, shipDock.pos.z));
        });
        if (isPlayer) actor.dropCooldown = 0.1; else actor.cooldown = 0.14;
      }
    }

    if (state.unlocks.notGate) {
      if (canDrop && actor.stack.length > 0 && notMachine.inQueue.length < 4 && dist2D(actor.pos, notMachine.inPos) < 1.35) {
        const popped = popFromStack(actor, (it) => it.kind === '0' || it.kind === '1');
        if (popped) {
          const fly = createBitMesh(popped.kind);
          launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(notMachine.pos.x, 1.1, notMachine.pos.z), 0.22, 1.4, () => {
            scene.remove(fly);
            notMachine.inQueue.push(popped.kind);
          });
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.14; } else actor.cooldown = 0.2;
        }
      }
      if (canPick && actor.stack.length < cap && notMachine.outItems.length > 0 && dist2D(actor.pos, notMachine.outPos) < 1.35) {
        if (takeOutputTray(notMachine.outItems, actor)) {
          if (isPlayer) actor.pickupCooldown = 0.12; else actor.cooldown = 0.18;
        }
      }
    }

    if (state.unlocks.andGate) {
      tryDualMachine(andMachine, actor, isPlayer, canDrop, canPick, cap, (it) => BIT_DEF[it.kind].num <= 1);
    }
    if (state.unlocks.adder) {
      tryDualMachine(adderMachine, actor, isPlayer, canDrop, canPick, cap, (it) => BIT_DEF[it.kind].num <= 1);
    }
    if (state.unlocks.xorGate) {
      tryDualMachine(xorMachine, actor, isPlayer, canDrop, canPick, cap, (it) => BIT_DEF[it.kind].num <= 1);
    }

    if (state.unlocks.shifter) {
      if (canDrop && actor.stack.length > 0 && shiftMachine.inQueue.length < 4 && dist2D(actor.pos, shiftMachine.inPos) < 1.4) {
        const popped = popFromStack(actor, (it) => isShiftable(it.kind));
        if (popped) {
          const fly = createBitMesh(popped.kind);
          launchFlyItem(fly, getStackSlotWorld(actor, actor.stack.length), new THREE.Vector3(shiftMachine.pos.x, 1.1, shiftMachine.pos.z), 0.22, 1.4, () => {
            scene.remove(fly);
            shiftMachine.inQueue.push(popped.kind);
          });
          if (isPlayer) { sfxDrop(); actor.dropCooldown = 0.16; } else actor.cooldown = 0.2;
        }
      }
      if (canPick && actor.stack.length < cap && shiftMachine.outItems.length > 0 && dist2D(actor.pos, shiftMachine.outPos) < 1.45) {
        if (takeOutputTray(shiftMachine.outItems, actor)) {
          if (isPlayer) actor.pickupCooldown = 0.12; else actor.cooldown = 0.18;
        }
      }
    }

    if (state.unlocks.bytePacker) {
      tryDualMachine(byteMachine, actor, isPlayer, canDrop, canPick, cap, (it) => isByteInput(it.kind));
    }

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
            pad.label.sNode.textContent = `$${Math.max(0, pad.cost - pad.paid)}`;
            actor.drainCooldown = 0.055;
            sfxCoin(2);
            updateHUD();

            const coin = new THREE.Mesh(coinGeo, coinMat);
            launchFlyItem(coin, new THREE.Vector3(actor.pos.x, 1.2, actor.pos.z), new THREE.Vector3(pad.pos.x, 0.2, pad.pos.z), 0.18, 1.35, () => scene.remove(coin));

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
     MULTI-ROBOT AI
     ========================================================================= */
  function pickBotTarget(b) {
    const mode = state.botMode === 'auto' ? b.role : state.botMode;
    const dockTarget = new THREE.Vector3(shipDock.pos.x, 0, shipDock.pos.z - 0.7);

    if (mode === 'ship') {
      if (b.stack.length >= b.capacity) return dockTarget;
      if (state.unlocks.bytePacker && byteMachine.outItems.some((i) => i.ready)) return byteMachine.outPos;
      if (state.unlocks.shifter && shiftMachine.outItems.some((i) => i.ready)) return shiftMachine.outPos;
      if (state.unlocks.adder && adderMachine.outItems.some((i) => i.ready)) return adderMachine.outPos;
      if (state.unlocks.xorGate && xorMachine.outItems.some((i) => i.ready)) return xorMachine.outPos;
      if (state.unlocks.andGate && andMachine.outItems.some((i) => i.ready)) return andMachine.outPos;
      if (state.unlocks.notGate && notMachine.outItems.some((i) => i.ready)) return notMachine.outPos;
      if (b.stack.length > 0) return dockTarget;
      return new THREE.Vector3(spawners[1].pos.x + 1.1, 0, spawners[1].pos.z);
    }

    if (mode === 'feed') {
      const has1 = b.stack.some((s) => BIT_DEF[s.kind].num === 1);
      const has0 = b.stack.some((s) => BIT_DEF[s.kind].num === 0);
      if (has1 && state.unlocks.adder && (adderMachine.slotA === null || adderMachine.slotB === null)) {
        return adderMachine.slotA === null ? adderMachine.inAPos : adderMachine.inBPos;
      }
      if (has1 && state.unlocks.andGate && (andMachine.slotA === null || andMachine.slotB === null)) {
        return andMachine.slotA === null ? andMachine.inAPos : andMachine.inBPos;
      }
      if (has0 && state.unlocks.notGate && notMachine.inQueue.length < 3) {
        return notMachine.inPos;
      }
      if (b.stack.length >= b.capacity) return dockTarget;
      if (state.unlocks.adder || state.unlocks.andGate) {
        return new THREE.Vector3(spawners[1].pos.x + 1.1, 0, spawners[1].pos.z);
      }
      return new THREE.Vector3(spawners[0].pos.x + 1.1, 0, spawners[0].pos.z);
    }

    const hasShiftable = b.stack.some((s) => isShiftable(s.kind));
    const hasByteIn = b.stack.some((s) => isByteInput(s.kind));
    if (hasByteIn && state.unlocks.bytePacker && (byteMachine.slotA === null || byteMachine.slotB === null)) {
      return byteMachine.slotA === null ? byteMachine.inAPos : byteMachine.inBPos;
    }
    if (hasShiftable && state.unlocks.shifter && shiftMachine.inQueue.length < 3) {
      return shiftMachine.inPos;
    }
    if (b.stack.length >= b.capacity) return dockTarget;
    if (state.unlocks.adder && adderMachine.outItems.some((i) => i.ready)) return adderMachine.outPos;
    if (state.unlocks.shifter && shiftMachine.outItems.some((i) => i.ready)) return shiftMachine.outPos;
    if (b.stack.length > 0) return dockTarget;
    return new THREE.Vector3(spawners[1].pos.x + 1.1, 0, spawners[1].pos.z);
  }

  function updateBots(dt) {
    bots.forEach((b) => {
      if (!b.active) return;
      const target = pickBotTarget(b);
      let moving = false;
      if (target) {
        const dx = target.x - b.pos.x;
        const dz = target.z - b.pos.z;
        const d = Math.hypot(dx, dz);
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

    if (state.unlocks.notGate) {
      animatePopIn(notMachine.model, dt);
      if (notMachine.inQueue.length > 0 && notMachine.outItems.length < notMachine.maxOut) {
        notMachine.procTimer += dt;
        notMachine.model.piston.position.y = 1.85 - Math.sin(notMachine.procTimer * 10) * 0.22;
        if (notMachine.procTimer >= 0.45) {
          notMachine.procTimer = 0;
          notMachine.model.piston.position.y = 1.85;
          const b = bitVal(notMachine.inQueue.shift());
          pushOutputTray(notMachine.outItems, b === 0 ? 'not1' : 'not0', new THREE.Vector3(notMachine.pos.x, 1.4, notMachine.pos.z), notMachine.outPos);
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
        if (andMachine.procTimer >= 0.5) {
          andMachine.procTimer = 0;
          andMachine.model.piston.position.y = 1.85;
          const a = bitVal(andMachine.slotA);
          const b = bitVal(andMachine.slotB);
          andMachine.slotA = null; andMachine.slotB = null;
          andMachine.labelA.sNode.textContent = 'Empty';
          andMachine.labelB.sNode.textContent = 'Empty';
          const res = a & b;
          pushOutputTray(andMachine.outItems, res ? 'and1' : 'and0', new THREE.Vector3(andMachine.pos.x, 1.4, andMachine.pos.z), andMachine.outPos);
          if (res) sfxGateOk(); else sfxGateZero();
          recordRule(`AND_${a}${b}`, new THREE.Vector3(andMachine.pos.x, 2.4, andMachine.pos.z), `${a} & ${b} = ${res}`, res ? '#fde047' : '#94a3b8');
        }
      }
    }

    if (state.unlocks.adder) {
      animatePopIn(adderMachine.model, dt);
      if (adderMachine.slotA !== null && adderMachine.slotB !== null && adderMachine.outItems.length < adderMachine.maxOut) {
        adderMachine.procTimer += dt;
        adderMachine.model.piston.position.y = 1.85 - Math.sin(adderMachine.procTimer * 9) * 0.28;
        if (adderMachine.procTimer >= 0.52) {
          adderMachine.procTimer = 0;
          adderMachine.model.piston.position.y = 1.85;
          const a = bitVal(adderMachine.slotA);
          const b = bitVal(adderMachine.slotB);
          adderMachine.slotA = null; adderMachine.slotB = null;
          adderMachine.labelA.sNode.textContent = 'Empty';
          adderMachine.labelB.sNode.textContent = 'Empty';
          const sum = a + b;
          const outKind = sum === 2 ? 'num2' : sum === 1 ? '1' : '0';
          pushOutputTray(adderMachine.outItems, outKind, new THREE.Vector3(adderMachine.pos.x, 1.4, adderMachine.pos.z), adderMachine.outPos);
          if (sum === 2) {
            sfxGateOk();
            recordRule('ADD_11', new THREE.Vector3(adderMachine.pos.x, 2.5, adderMachine.pos.z), '1 + 1 = 2 (10₂)!', '#fb923c');
          } else {
            sfxGateZero();
            spawnFloatText(new THREE.Vector3(adderMachine.pos.x, 2.4, adderMachine.pos.z), `${a} + ${b} = ${sum}`, '#cbd5e1');
          }
        }
      }
    }

    if (state.unlocks.xorGate) {
      animatePopIn(xorMachine.model, dt);
      if (xorMachine.slotA !== null && xorMachine.slotB !== null && xorMachine.outItems.length < xorMachine.maxOut) {
        xorMachine.procTimer += dt;
        xorMachine.model.piston.position.y = 1.85 - Math.sin(xorMachine.procTimer * 9) * 0.28;
        if (xorMachine.procTimer >= 0.5) {
          xorMachine.procTimer = 0;
          xorMachine.model.piston.position.y = 1.85;
          const a = bitVal(xorMachine.slotA);
          const b = bitVal(xorMachine.slotB);
          xorMachine.slotA = null; xorMachine.slotB = null;
          xorMachine.labelA.sNode.textContent = 'Empty';
          xorMachine.labelB.sNode.textContent = 'Empty';
          const res = a ^ b;
          pushOutputTray(xorMachine.outItems, res ? 'xor1' : 'xor0', new THREE.Vector3(xorMachine.pos.x, 1.4, xorMachine.pos.z), xorMachine.outPos);
          if (res) sfxGateOk(); else sfxGateZero();
          const ruleKey = `XOR_${a}${b}`;
          if (LOGIC_RULES.some((r) => r.id === ruleKey)) {
            recordRule(ruleKey, new THREE.Vector3(xorMachine.pos.x, 2.4, xorMachine.pos.z), `${a} ^ ${b} = ${res}`, res ? '#e9d5ff' : '#94a3b8');
          } else {
            spawnFloatText(new THREE.Vector3(xorMachine.pos.x, 2.4, xorMachine.pos.z), `${a} ^ ${b} = ${res}`, '#94a3b8');
          }
        }
      }
    }

    if (state.unlocks.shifter) {
      animatePopIn(shiftMachine.model, dt);
      if (shiftMachine.inQueue.length > 0 && shiftMachine.outItems.length < shiftMachine.maxOut) {
        shiftMachine.procTimer += dt;
        shiftMachine.model.piston.position.y = 1.85 - Math.sin(shiftMachine.procTimer * 10) * 0.25;
        if (shiftMachine.procTimer >= 0.5) {
          shiftMachine.procTimer = 0;
          shiftMachine.model.piston.position.y = 1.85;
          const inp = shiftMachine.inQueue.shift();
          const map = {
            num2: { next: 'num4',  rule: 'SHL_2', txt: '2 << 1 = 4 (100₂)!',   col: '#f472b6' },
            num4: { next: 'num8',  rule: 'SHL_4', txt: '4 << 1 = 8 (1000₂)!',  col: '#a78bfa' },
            num8: { next: 'num16', rule: 'SHL_8', txt: '8 << 1 = 16 (10000₂)!', col: '#22d3ee' },
          };
          const entry = map[inp];
          if (entry) {
            pushOutputTray(shiftMachine.outItems, entry.next, new THREE.Vector3(shiftMachine.pos.x, 1.4, shiftMachine.pos.z), shiftMachine.outPos);
            sfxGateOk();
            recordRule(entry.rule, new THREE.Vector3(shiftMachine.pos.x, 2.5, shiftMachine.pos.z), entry.txt, entry.col);
          }
        }
      }
    }

    if (state.unlocks.bytePacker) {
      animatePopIn(byteMachine.model, dt);
      if (byteMachine.slotA !== null && byteMachine.slotB !== null && byteMachine.outItems.length < byteMachine.maxOut) {
        byteMachine.procTimer += dt;
        byteMachine.model.piston.position.y = 1.85 - Math.sin(byteMachine.procTimer * 8) * 0.3;
        if (byteMachine.procTimer >= 0.65) {
          byteMachine.procTimer = 0;
          byteMachine.model.piston.position.y = 1.85;
          byteMachine.slotA = null; byteMachine.slotB = null;
          byteMachine.labelA.sNode.textContent = '4/8/16';
          byteMachine.labelB.sNode.textContent = '4/8/16';
          pushOutputTray(byteMachine.outItems, 'byte', new THREE.Vector3(byteMachine.pos.x, 1.5, byteMachine.pos.z), byteMachine.outPos);
          sfxUnlock();
          recordRule('BYTE_FF', new THREE.Vector3(byteMachine.pos.x, 2.7, byteMachine.pos.z), 'BYTE CRATE 0xFF ($980)!', '#fde047');
        }
      }
    }

    if (state.unlocks.ifBelt) {
      ifBeltTimer += dt;
      if (ifBeltTimer >= 1.3) {
        ifBeltTimer = 0;
        if (notMachine.inQueue.length < 3 && notMachine.outItems.length < notMachine.maxOut) {
          const fly0 = createBitMesh('0');
          launchFlyItem(fly0, new THREE.Vector3(spawners[0].pos.x, 0.5, spawners[0].pos.z), new THREE.Vector3(notMachine.pos.x, 1.1, notMachine.pos.z), 0.7, 0.6, () => {
            scene.remove(fly0);
            notMachine.inQueue.push('0');
          });
        }
        if (state.unlocks.adder && (adderMachine.slotA === null || adderMachine.slotB === null)) {
          const useA = adderMachine.slotA === null;
          const t = useA ? adderMachine.inAPos : adderMachine.inBPos;
          const fly1 = createBitMesh('1');
          launchFlyItem(fly1, new THREE.Vector3(spawners[1].pos.x, 0.5, spawners[1].pos.z), new THREE.Vector3(t.x, 0.7, t.z), 0.8, 0.7, () => {
            scene.remove(fly1);
            if (useA && adderMachine.slotA === null) {
              adderMachine.slotA = '1';
              adderMachine.labelA.sNode.textContent = 'Loaded: 1';
            } else if (!useA && adderMachine.slotB === null) {
              adderMachine.slotB = '1';
              adderMachine.labelB.sNode.textContent = 'Loaded: 1';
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

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.comboCount = 0;
        updateHUD();
      }
    }

    let ix = joy.dx;
    let iy = joy.dy;
    if (keys.KeyW || keys.ArrowUp) iy -= 1;
    if (keys.KeyS || keys.ArrowDown) iy += 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;

    const mag = Math.hypot(ix, iy);
    const moving = mag > 0.05;
    if (moving) {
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
      player.rotY += diff * Math.min(1, dt * 15);
      player.walkCycle += dt * 14;
    }

    player.char.root.position.copy(player.pos);
    player.char.root.rotation.y = player.rotY;
    animateRobot(player.char, moving, player.walkCycle, dt);

    const desiredCamX = player.pos.x * 0.7 + camOffset.x;
    const desiredCamZ = player.pos.z * 0.7 + camOffset.z;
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
    for (let i = 0; i < 3; i++) {
      const mesh = createBitMesh(sp.kind);
      const target = new THREE.Vector3(
        sp.trayPos.x + ((i % 2) - 0.5) * 0.72,
        0.34 + Math.floor(i / 2) * 0.48,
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
