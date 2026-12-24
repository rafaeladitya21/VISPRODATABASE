/* =========================================================
   Plotting Kamera Live Cam — tampilan 3D (Three.js / WebGL).
   Dimuat otomatis oleh plot-kamera.js (modul). Bila gagal (offline / tanpa WebGL) denah SVG tetap dipakai.
   Data tidak berubah: kamera tetap di koordinat denah 1000×640 (x, y) + rot (0° = ke panggung, searah jarum jam).
   Skala: 1 satuan denah = 5 cm → venue 50 × 32 m. Dunia: X = kiri-kanan, Z = jauh dari panggung, Y = tinggi.
   ========================================================= */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const core = window.MH && MH.plotKameraCore;
if (core) {
  try { init(); } catch (e) { console.warn('Plotting 3D tidak aktif, pakai denah 2D:', e); }
}

function init() {
  const { root, S, TIPE, warna, W, H } = core;
  const canvasBox = root.querySelector('.pk-canvas');
  const SC = 0.05;
  const toX = x => (x - 500) * SC, toZ = y => y * SC;
  const toPlan = (X, Z) => ({ x: Math.max(0, Math.min(W, Math.round(X / SC + 500))), y: Math.max(0, Math.min(H, Math.round(Z / SC))) });

  /* ---------- Kerangka DOM ---------- */
  const wrap = document.createElement('div');
  wrap.className = 'pk3';
  wrap.innerHTML =
    '<canvas class="pk3-canvas" aria-label="Denah konser 3D. Klik dua kali di lantai untuk menaruh kamera, seret kamera untuk memindah, Delete untuk menghapus."></canvas>' +
    '<div class="pk3-labels" aria-hidden="false"></div>' +
    '<div class="pk3-tools" role="toolbar" aria-label="Sudut pandang">' +
      '<button type="button" data-view="persp" class="is-on">3D</button>' +
      '<button type="button" data-view="side">Samping</button>' +
      '<button type="button" data-view="top">Atas</button>' +
    '</div>';
  canvasBox.appendChild(wrap);
  const canvas = wrap.querySelector('canvas'), labels = wrap.querySelector('.pk3-labels');

  /* ---------- Renderer, scene, kamera ---------- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  // Ketajaman: render 1,5× resolusi layar (maks 3×) dan ikut berubah saat browser di-zoom, supaya tidak pecah
  const pixelRatio = () => Math.min(Math.max((window.devicePixelRatio || 1) * 1.5, 1.5), 3);
  renderer.setPixelRatio(pixelRatio());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9ecf0);
  scene.fog = new THREE.Fog(0xe9ecf0, 95, 190);
  scene.environment = envMap();

  const cam = new THREE.PerspectiveCamera(27, 16 / 10, 0.5, 600);
  const VIEWS = {
    persp: { pos: new THREE.Vector3(0, 36, 86), tgt: new THREE.Vector3(0, 2, 15.5) },
    side:  { pos: new THREE.Vector3(-60, 24, 48), tgt: new THREE.Vector3(0, 3.5, 12) },
    top:   { pos: new THREE.Vector3(0, 74, 17.3), tgt: new THREE.Vector3(0, 0, 17) }
  };
  const view = { pos: VIEWS.persp.pos.clone(), tgt: VIEWS.persp.tgt.clone() };
  cam.position.copy(view.pos); cam.lookAt(view.tgt);

  // Cahaya: langit + matahari (bayangan lembut) + lampu isi
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8d939b, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-22, 42, 34);
  sun.target.position.set(0, 0, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 34, bottom: -34, near: 1, far: 140 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xdfe6ff, 0.55);
  fill.position.set(30, 18, 40);
  scene.add(fill);

  /* ---------- Material ---------- */
  const std = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, metalness, roughness }, extra || {}));
  const MAT = {
    ground: std(0xd8dbe0, 0, 0.96),
    field: std(0xcfd3d9, 0, 0.98),
    pit: std(0xc3c7ce, 0, 0.9),
    alu: std(0xd5d9de, 0.92, 0.28),
    aluDark: std(0xa9aeb6, 0.9, 0.35),
    steel: std(0x8d939b, 0.85, 0.4),
    black: std(0x1d1f23, 0.25, 0.6),
    rubber: std(0x101113, 0, 0.9),
    speaker: std(0x17191c, 0.1, 0.82),
    deck: std(0x2b2e34, 0.05, 0.7),
    fabric: std(0xf4f5f7, 0, 0.95, { side: THREE.DoubleSide }),
    canopy: std(0xfafafa, 0, 0.9, { side: THREE.DoubleSide }),
    plate: std(0x9aa0a8, 0.9, 0.45),
    lens: std(0x0b0d12, 0.6, 0.15),
    glass: std(0x1a2a4a, 1, 0.05),
    shirt: std(0x2f343c, 0, 0.85),
    skin: std(0xc89b7b, 0, 0.7)
  };
  MAT.mesh = std(0xc9cdd3, 0.9, 0.35, { alphaMap: meshTex(), transparent: true, side: THREE.DoubleSide, alphaTest: 0.35 });
  MAT.checker = std(0x7d838c, 0.85, 0.5, { map: checkerTex() });
  MAT.grille = std(0x222428, 0.2, 0.9, { map: grilleTex() });

  let target = scene;   // induk default untuk add() (panggung buatan dikumpulkan di grup sendiri)
  const add = (geo, mat, x, y, z, parent) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    (parent || target).add(m);
    return m;
  };

  /* ---------- Pipa (semua pipa aluminium digambar sebagai InstancedMesh) ---------- */
  const tubes = [];   // [ax, ay, az, bx, by, bz, r, matKey]
  const tube = (a, b, r, k) => tubes.push([a.x, a.y, a.z, b.x, b.y, b.z, r, k || 'alu']);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  /** Truss kotak 4 batang + diagonal zig-zag di keempat sisi */
  function truss(a, b, size) {
    size = size || 0.4;
    const d = b.clone().sub(a), len = d.length();
    d.normalize();
    const ref = Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
    const p = d.clone().cross(ref).normalize().multiplyScalar(size / 2);
    const q = d.clone().cross(p).normalize().multiplyScalar(size / 2);
    const cs = [p.clone().add(q), p.clone().sub(q), p.clone().negate().sub(q), p.clone().negate().add(q)];
    cs.forEach(c => tube(a.clone().add(c), b.clone().add(c), 0.026));
    const n = Math.max(1, Math.round(len / size));
    for (let f = 0; f < 4; f++) {
      const c1 = cs[f], c2 = cs[(f + 1) % 4];
      for (let i = 0; i < n; i++) {
        const t0 = a.clone().addScaledVector(d, len * i / n), t1 = a.clone().addScaledVector(d, len * (i + 1) / n);
        tube(t0.clone().add(i % 2 ? c1 : c2), t1.clone().add(i % 2 ? c2 : c1), 0.011);
      }
      tube(a.clone().add(c1), a.clone().add(c2), 0.013);
      tube(b.clone().add(c1), b.clone().add(c2), 0.013);
    }
  }
  function flushTubes(parent) {
    const groups = {};
    tubes.forEach(t => { (groups[t[7]] = groups[t[7]] || []).push(t); });
    const geo = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
    const up = V(0, 1, 0), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), a = V(), b = V(), mid = V(), sc = V();
    Object.keys(groups).forEach(k => {
      const list = groups[k], inst = new THREE.InstancedMesh(geo, MAT[k], list.length);
      list.forEach((t, i) => {
        a.set(t[0], t[1], t[2]); b.set(t[3], t[4], t[5]);
        const dir = b.clone().sub(a), len = dir.length();
        q.setFromUnitVectors(up, dir.normalize());
        mid.copy(a).add(b).multiplyScalar(0.5);
        sc.set(t[6], len, t[6]);
        inst.setMatrixAt(i, m4.compose(mid, q, sc));
      });
      inst.castShadow = true; inst.receiveShadow = true;
      (parent || scene).add(inst);
    });
    tubes.length = 0;
  }

  /* =========================================================
     VENUE
     ========================================================= */
  // Lantai
  const ground = add(new THREE.PlaneGeometry(600, 600), MAT.ground, 0, 0, 0);
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false;
  const field = add(new THREE.PlaneGeometry(50, 32), MAT.field, 0, 0.004, 16);
  field.rotation.x = -Math.PI / 2; field.castShadow = false;
  const pitFloor = add(new THREE.PlaneGeometry(31, 2.6), MAT.pit, 0, 0.008, 8.9);
  pitFloor.rotation.x = -Math.PI / 2; pitFloor.castShadow = false;

  const stageProc = new THREE.Group();   // panggung buatan: cadangan sampai model SketchUp termuat
  scene.add(stageProc);
  target = stageProc;
  /* --- Panggung: dek di atas scaffolding --- */
  const SX = 11.5, ZB = 1.7, ZF = 7.5, DH = 1.6, TOP = 10, RIDGE = 12.6;
  add(new THREE.BoxGeometry(SX * 2 + 0.6, 0.14, ZF - ZB + 0.4), MAT.deck, 0, DH - 0.07, (ZB + ZF) / 2);
  add(new THREE.BoxGeometry(SX * 2 + 0.6, 0.06, 0.06), MAT.aluDark, 0, DH - 0.12, ZF + 0.2);
  for (let x = -SX; x <= SX + 0.01; x += 1.5) {
    [ZB + 0.1, (ZB + ZF) / 2, ZF].forEach(z => tube(V(x, 0, z), V(x, DH - 0.14, z), 0.03, 'steel'));
  }
  [ZB + 0.1, (ZB + ZF) / 2, ZF].forEach(z => {
    tube(V(-SX, 0.15, z), V(SX, 0.15, z), 0.025, 'steel');
    tube(V(-SX, DH - 0.2, z), V(SX, DH - 0.2, z), 0.025, 'steel');
  });
  for (let x = -SX; x < SX - 0.01; x += 1.5) {   // silang di muka depan
    tube(V(x, 0.15, ZF), V(x + 1.5, DH - 0.2, ZF), 0.018, 'steel');
    tube(V(x, DH - 0.2, ZF), V(x + 1.5, 0.15, ZF), 0.018, 'steel');
  }
  // Tangga samping kiri
  for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(1.1, 0.06, 0.3), MAT.aluDark, -SX - 0.9, 0.25 + i * 0.25, ZF - 0.4 - i * 0.28);
  tube(V(-SX - 0.35, 0.2, ZF - 0.2), V(-SX - 0.35, DH + 0.9, ZF - 1.8), 0.02);

  /* --- Atap rangka truss --- */
  const corners = [[-SX, ZB], [SX, ZB], [-SX, ZF], [SX, ZF]];
  corners.forEach(([x, z]) => {
    truss(V(x, 0, z), V(x, TOP, z), 0.4);
    add(new THREE.BoxGeometry(0.8, 0.04, 0.8), MAT.steel, x, 0.02, z);
  });
  truss(V(-SX, TOP, ZB), V(SX, TOP, ZB), 0.4);
  truss(V(-SX, TOP, ZF), V(SX, TOP, ZF), 0.4);
  truss(V(-SX, TOP, ZB), V(-SX, TOP, ZF), 0.4);
  truss(V(SX, TOP, ZB), V(SX, TOP, ZF), 0.4);
  [ZB, ZF].forEach(z => { truss(V(-SX, TOP, z), V(0, RIDGE, z), 0.35); truss(V(SX, TOP, z), V(0, RIDGE, z), 0.35); });
  truss(V(0, RIDGE, ZB), V(0, RIDGE, ZF), 0.35);
  // Kain atap (dua bidang miring)
  [-1, 1].forEach(s => {
    const g = new THREE.BufferGeometry();
    const e = SX + 0.4, z1 = ZB - 0.5, z2 = ZF + 0.5, yE = TOP + 0.3, yR = RIDGE + 0.32;
    g.setAttribute('position', new THREE.Float32BufferAttribute([s * e, yE, z1, 0, yR, z1, 0, yR, z2, s * e, yE, z1, 0, yR, z2, s * e, yE, z2], 3));
    g.computeVertexNormals();
    const m = add(g, MAT.canopy, 0, 0, 0);
    m.receiveShadow = false;
  });
  // Backdrop + layar LED
  add(new THREE.PlaneGeometry(SX * 2 - 0.6, TOP - DH - 0.5), MAT.fabric, 0, DH + (TOP - DH - 0.5) / 2, ZB + 0.05);
  const led = add(new THREE.PlaneGeometry(14, 6.3), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: ledTex(), emissiveIntensity: 1.15, roughness: 0.4 }), 0, DH + 0.9 + 3.15, ZB + 0.12);
  led.castShadow = false;
  add(new THREE.BoxGeometry(14.3, 6.6, 0.12), MAT.black, 0, DH + 0.9 + 3.15, ZB + 0.04).castShadow = false;
  // Lampu moving head di truss depan + sorot cahaya
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let x = -9.9; x <= 9.91; x += 2.2) {
    const y = TOP - 0.45;
    add(new THREE.BoxGeometry(0.34, 0.16, 0.26), MAT.black, x, y, ZF);
    const head = add(new THREE.CylinderGeometry(0.15, 0.15, 0.32, 16), MAT.black, x, y - 0.3, ZF);
    head.rotation.x = 0.5;
    const len = 8.6, beam = new THREE.Mesh(new THREE.ConeGeometry(1.15, len, 24, 1, true), beamMat);
    const from = V(x, y - 0.35, ZF), to = V(x * 0.55, DH, ZB + 2.4 + Math.abs(x) * 0.1);
    beam.position.copy(from).add(to).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(V(0, -1, 0), to.clone().sub(from).normalize());
    beam.scale.y = from.distanceTo(to) / len;
    target.add(beam);
  }
  // Monitor wedge, riser drum, ampli, stand mic
  const wedgeGeo = new THREE.BoxGeometry(0.75, 0.38, 0.55);
  [-4.5, -1.2, 1.2, 4.5].forEach(x => { const w = add(wedgeGeo, MAT.speaker, x, DH + 0.2, ZF - 0.55); w.rotation.x = -0.45; });
  add(new THREE.BoxGeometry(3.4, 0.45, 2.6), MAT.black, 0, DH + 0.22, ZB + 2.3);
  add(new THREE.BoxGeometry(0.75, 0.9, 0.4), MAT.speaker, -6.5, DH + 0.45, ZB + 1.6);
  add(new THREE.BoxGeometry(0.75, 0.9, 0.4), MAT.speaker, 6.5, DH + 0.45, ZB + 1.6);
  [-3, 0, 3].forEach(x => tube(V(x, DH, ZF - 1.4), V(x, DH + 1.55, ZF - 1.4), 0.012, 'black'));

  /* --- Tiang sayap + line array + subwoofer --- */
  [-1, 1].forEach(s => {
    const wx = s * 14.6, wz = ZF - 0.9;
    truss(V(wx, 0, wz), V(wx, TOP + 1, wz), 0.35);
    truss(V(wx, TOP + 1, wz), V(s * SX, TOP, ZF), 0.3);
    add(new THREE.BoxGeometry(0.7, 0.04, 0.7), MAT.steel, wx, 0.02, wz);
    const hx = s * 13.3;
    tube(V(hx, TOP + 0.62, wz + 0.5), V(hx, TOP - 0.6, wz + 0.5), 0.012, 'steel');
    add(new THREE.BoxGeometry(1.25, 0.1, 0.8), MAT.black, hx, TOP - 0.65, wz + 0.5);
    let y = TOP - 0.75, z = wz + 0.5, ang = 0;
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const boxm = add(new THREE.BoxGeometry(1.2, 0.34, 0.7), [MAT.speaker, MAT.speaker, MAT.speaker, MAT.speaker, MAT.grille, MAT.speaker], 0, -0.17, 0, g);
      boxm.castShadow = true;
      g.position.set(hx, y, z);
      g.rotation.x = ang;
      target.add(g);
      y -= 0.34 * Math.cos(ang); z += 0.34 * Math.sin(ang);
      ang += 0.035 + i * 0.012;
    }
    const sx0 = s * 13.6;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        add(new THREE.BoxGeometry(1.25, 0.66, 0.95), [MAT.speaker, MAT.speaker, MAT.speaker, MAT.speaker, MAT.grille, MAT.speaker],
          sx0 + s * c * 1.3, 0.33 + r * 0.67, ZF + 0.1);
      }
    }
  });

  flushTubes(stageProc);
  target = scene;

  const barProc = new THREE.Group();   // barikade buatan: cadangan sampai model Mojo termuat
  scene.add(barProc);
  /* --- Barikade panggung modular (panel jaring + A-frame + pelat injakan) --- */
  const BZ = 10.2, BH = 1.2, MOD = 1.25;
  const panelGeo = new THREE.PlaneGeometry(MOD - 0.12, BH - 0.12);
  const plateGeo = new THREE.BoxGeometry(MOD - 0.04, 0.025, 1.0);
  const nMod = Math.round(34 / MOD);
  const panels = new THREE.InstancedMesh(panelGeo, MAT.mesh, nMod), plates = new THREE.InstancedMesh(plateGeo, MAT.checker, nMod);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < nMod; i++) {
    const x0 = -nMod * MOD / 2 + i * MOD, x1 = x0 + MOD, xm = (x0 + x1) / 2;
    panels.setMatrixAt(i, m4.makeTranslation(xm, BH / 2 + 0.04, BZ));
    plates.setMatrixAt(i, m4.makeTranslation(xm, 0.0125, BZ + 0.52));
    // Rangka panel
    tube(V(x0 + 0.04, 0.02, BZ), V(x0 + 0.04, BH, BZ), 0.025);
    tube(V(x1 - 0.04, 0.02, BZ), V(x1 - 0.04, BH, BZ), 0.025);
    tube(V(x0 + 0.04, BH, BZ), V(x1 - 0.04, BH, BZ), 0.03);
    tube(V(x0 + 0.04, 0.06, BZ), V(x1 - 0.04, 0.06, BZ), 0.02);
    // A-frame di sisi pit (ke arah panggung)
    [x0 + 0.22, x1 - 0.22].forEach(x => {
      tube(V(x, BH - 0.05, BZ - 0.02), V(x, 0.03, BZ - 0.95), 0.022);
      tube(V(x, 0.03, BZ - 0.95), V(x, 0.03, BZ + 1.02), 0.022);
      tube(V(x, 0.62, BZ - 0.02), V(x, 0.03, BZ - 0.5), 0.015);
    });
    tube(V(x0 + 0.22, 0.03, BZ - 0.95), V(x1 - 0.22, 0.03, BZ - 0.95), 0.018);
  }
  [panels, plates].forEach(m => { m.castShadow = true; m.receiveShadow = true; barProc.add(m); });
  flushTubes(barProc);

  /* --- FOH: tenda + platform + meja mixer (cadangan sampai model FOH asli termuat) --- */
  const FZ = 23.5;
  const fohProc = new THREE.Group();
  scene.add(fohProc);
  target = fohProc;
  add(new THREE.BoxGeometry(7, 0.25, 3.2), MAT.deck, 0, 0.125, FZ);
  [[-3.4, -1.5], [3.4, -1.5], [-3.4, 1.5], [3.4, 1.5]].forEach(([x, z]) => tube(V(x, 0.25, FZ + z), V(x, 2.9, FZ + z), 0.035));
  add(new THREE.BoxGeometry(7.2, 0.18, 3.4), MAT.canopy, 0, 2.95, FZ);
  const roofG = new THREE.ConeGeometry(1, 1, 4, 1);
  roofG.rotateY(Math.PI / 4);
  const roof = add(roofG, MAT.canopy, 0, 3.55, FZ);
  roof.scale.set(7.2 / Math.SQRT2, 1.1, 3.4 / Math.SQRT2);
  const desk = add(new THREE.BoxGeometry(3.2, 0.85, 1.0), MAT.black, 0, 0.25 + 0.42, FZ + 0.2);
  desk.castShadow = true;
  const console1 = add(new THREE.BoxGeometry(2.6, 0.08, 0.9), MAT.speaker, 0, 0.25 + 0.92, FZ + 0.2);
  console1.rotation.x = 0.18;
  [-0.7, 0.7].forEach(x => { const sc = add(new THREE.BoxGeometry(0.55, 0.36, 0.04), MAT.lens, x, 0.25 + 1.25, FZ - 0.15); sc.rotation.x = -0.15; });
  add(new THREE.BoxGeometry(0.6, 1.2, 0.6), MAT.black, 2.6, 0.25 + 0.6, FZ + 0.6);
  flushTubes(fohProc);
  target = scene;


  flushTubes();

  /* =========================================================
     KAMERA LIVE CAM
     ========================================================= */
  const VIS = 1.7;   // model kamera diperbesar supaya terlihat di venue 50 m
  const camLayer = new THREE.Group();
  scene.add(camLayer);
  const colMats = {};
  const colMat = col => colMats[col] || (colMats[col] = std(col, 0.35, 0.4));
  const ringMats = {};
  const ringMat = col => ringMats[col] || (ringMats[col] = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false }));
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const G = {
    body: new THREE.BoxGeometry(0.24, 0.28, 0.56), stripe: new THREE.BoxGeometry(0.248, 0.05, 0.42),
    lens: new THREE.CylinderGeometry(0.085, 0.085, 0.34, 24), hood: new THREE.CylinderGeometry(0.125, 0.095, 0.11, 24, 1, true),
    glass: new THREE.CircleGeometry(0.08, 24), vf: new THREE.BoxGeometry(0.09, 0.08, 0.18), handle: new THREE.BoxGeometry(0.045, 0.045, 0.32),
    batt: new THREE.BoxGeometry(0.2, 0.2, 0.08), head: new THREE.BoxGeometry(0.16, 0.1, 0.16),
    ring: new THREE.RingGeometry(0.5, 0.62, 48), ringSel: new THREE.RingGeometry(0.72, 0.8, 48), hit: new THREE.CylinderGeometry(0.8, 0.8, 2.4, 12)
  };
  G.ring.rotateX(-Math.PI / 2); G.ringSel.rotateX(-Math.PI / 2);

  function camBody(col, s) {
    const g = new THREE.Group();
    add(G.body, MAT.black, 0, 0, 0, g);
    add(G.stripe, colMat(col), 0, 0.07, 0.02, g);
    const lens = add(G.lens, MAT.lens, 0, -0.01, -0.44, g); lens.rotation.x = Math.PI / 2;
    const hood = add(G.hood, MAT.black, 0, -0.01, -0.66, g); hood.rotation.x = Math.PI / 2;
    const gl = add(G.glass, MAT.glass, 0, -0.01, -0.612, g); gl.rotation.y = Math.PI;
    add(G.vf, MAT.black, -0.15, 0.14, -0.16, g);
    add(G.handle, MAT.black, 0, 0.21, -0.03, g);
    add(G.batt, MAT.black, 0, 0, 0.32, g);
    g.scale.setScalar(s || 1);
    return g;
  }
  function tripod(g, h) {
    const top = V(0, h - 0.06, 0);
    for (let k = 0; k < 3; k++) {
      const a = (k * 120 + 30) * Math.PI / 180, foot = V(Math.sin(a) * 0.46, 0, Math.cos(a) * 0.46);
      tubeMesh(g, top, foot, 0.017, MAT.black);
      tubeMesh(g, V(0, h * 0.35, 0), top.clone().lerp(foot, 0.62), 0.008, MAT.steel);
    }
    add(G.head, MAT.black, 0, h, 0, g);
    tubeMesh(g, V(0.06, h + 0.02, 0.2), V(0.18, h - 0.12, 0.7), 0.014, MAT.black);
  }
  function operator(g) {
    add(new THREE.CapsuleGeometry(0.21, 0.85, 4, 12), MAT.shirt, 0, 0.64, 0.15, g);
    add(new THREE.SphereGeometry(0.12, 16, 12), MAT.skin, 0, 1.4, 0.15, g);
  }
  function tubeMesh(parent, a, b, r, mat) {
    const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    m.castShadow = true;
    parent.add(m);
    return m;
  }
  /** Model per tipe; kembalikan tinggi kepala (untuk label) */
  let OPERATOR = null;                 // { parts, offset, rotY, height } — model operator + kamera (assets/models/operator.bin.gz)
  const OPERATOR_SCALE = 1.9;           // diperbesar supaya orang & kamera jelas terlihat di venue 50 m
  function buildModel(g, tipe, col, riser) {
    if (tipe === 'Drone') {
      const d = new THREE.Group(), y = 3.4;
      add(new THREE.BoxGeometry(0.3, 0.1, 0.34), colMat(col), 0, 0, 0, d);
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
        tubeMesh(d, V(0, 0, 0), V(sx * 0.3, 0.03, sz * 0.3), 0.018, MAT.black);
        add(new THREE.CylinderGeometry(0.17, 0.17, 0.01, 24), new THREE.MeshStandardMaterial({ color: 0x9aa0a8, transparent: true, opacity: 0.45 }), sx * 0.3, 0.06, sz * 0.3, d);
      });
      d.add(camBody(col, 0.35)); d.children[d.children.length - 1].position.set(0, -0.12, -0.05);
      d.position.y = y;
      g.add(d);
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, y, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5 }));
      line.position.y = y / 2;
      g.add(line);
      return y + 0.35;
    }
    if (tipe === 'Handheld') {
      operator(g);
      const b = camBody(col, 0.85); b.position.set(0.24, 1.5, -0.08); g.add(b);
      return 1.85;
    }
    if (tipe === 'Gimbal') {
      operator(g);
      tubeMesh(g, V(-0.16, 1.1, 0.05), V(0, 1.2, -0.38), 0.025, MAT.shirt);
      tubeMesh(g, V(0.16, 1.1, 0.05), V(0, 1.2, -0.38), 0.025, MAT.shirt);
      const ringG = add(new THREE.TorusGeometry(0.2, 0.018, 8, 32), MAT.black, 0, 1.12, -0.5, g); ringG.rotation.y = Math.PI / 2;
      const b = camBody(col, 0.6); b.position.set(0, 1.08, -0.52); g.add(b);
      return 1.75;
    }
    if (tipe === 'PTZ') {
      tubeMesh(g, V(0, 0, 0), V(0, 1.25, 0), 0.03, MAT.steel);
      add(new THREE.CylinderGeometry(0.28, 0.32, 0.04, 24), MAT.steel, 0, 0.02, 0, g);
      add(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 24), MAT.black, 0, 1.31, 0, g);
      add(new THREE.BoxGeometry(0.06, 0.26, 0.22), colMat(col), -0.15, 1.46, 0, g);
      add(new THREE.BoxGeometry(0.06, 0.26, 0.22), colMat(col), 0.15, 1.46, 0, g);
      const h = add(new THREE.SphereGeometry(0.13, 24, 16), MAT.black, 0, 1.5, 0, g);
      h.scale.set(1, 0.95, 1.2);
      const l = add(G.lens, MAT.lens, 0, 1.5, -0.2, g); l.rotation.x = Math.PI / 2; l.scale.set(0.8, 0.5, 0.8);
      return 1.75;
    }
    if (tipe === 'Jib / Crane') {
      tripod(g, 1.45);
      const piv = V(0, 1.6, 0), back = V(0, 1.25, 1.3), tip = V(0, 2.75, -2.7);
      tubeMesh(g, back, tip, 0.04, MAT.alu);
      add(new THREE.BoxGeometry(0.35, 0.35, 0.3), MAT.black, back.x, back.y - 0.05, back.z, g);
      add(new THREE.BoxGeometry(0.14, 0.12, 0.14), MAT.black, piv.x, piv.y, piv.z, g);
      const b = camBody(col, 0.75); b.position.set(0, tip.y - 0.25, tip.z - 0.1); g.add(b);
      return 3.0;
    }
    // Main / Wide, Close Up, Stage Cam: model operator + kamera tripod (SketchUp) bila sudah termuat
    if (OPERATOR) {
      const o = new THREE.Group(), withRiser = riser === true;
      (withRiser ? OPERATOR.parts : OPERATOR.bare).forEach(p => { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = p.cast; m.receiveShadow = true; o.add(m); });
      o.position.copy(OPERATOR.offset);
      if (!withRiser) o.position.y -= OPERATOR.riserH;   // tanpa riser: operator & tripod turun ke lantai
      const w = new THREE.Group();
      w.add(o);
      w.rotation.y = OPERATOR.rotY;
      w.scale.setScalar(OPERATOR_SCALE / VIS);
      g.add(w);
      return (OPERATOR.height - (withRiser ? 0 : OPERATOR.riserH)) * OPERATOR_SCALE / VIS;
    }
    const lowH = tipe === 'Stage Cam' ? 0.9 : 1.32;
    tripod(g, lowH);
    const b = camBody(col, tipe === 'Close Up' ? 1.05 : 1); b.position.y = lowH + 0.2;
    if (tipe === 'Close Up') { b.children[2].scale.y = 1.9; b.children[2].position.z = -0.56; b.children[3].position.z = -0.9; b.children[4].position.z = -0.84; }
    g.add(b);
    return lowH + 0.55;
  }
  /** Sorot bidik: kipas di lantai, memudar ke ujung (warna RGBA per titik) */
  function fanGeo(col, R, half, a0) {
    const seg = 20, pos = [], cl = [], c = new THREE.Color(col);
    for (let i = 0; i < seg; i++) {
      const t0 = -half + 2 * half * i / seg, t1 = -half + 2 * half * (i + 1) / seg;
      pos.push(0, 0, 0, Math.sin(t0) * R, 0, -Math.cos(t0) * R, Math.sin(t1) * R, 0, -Math.cos(t1) * R);
      cl.push(c.r, c.g, c.b, a0, c.r, c.g, c.b, 0, c.r, c.g, c.b, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 4));
    return g;
  }
  const fanMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });

  let camObjs = [];   // { g, hit, i, topY }
  function disposeTree(o) {
    o.traverse(n => {
      if (n.geometry && !n.geometry.userData.shared && !Object.values(G).includes(n.geometry)) n.geometry.dispose();
    });
  }
  function update() {
    camObjs.forEach(o => { camLayer.remove(o.g); disposeTree(o.g); });
    camObjs = [];
    labels.innerHTML = '';
    S.cams.forEach((c, i) => {
      const col = warna[c.tipe] || TIPE[0][1], sel = i === S.sel;
      const g = new THREE.Group();
      g.position.set(toX(c.x), groundY(toX(c.x), toZ(c.y)), toZ(c.y));
      g.rotation.y = -c.rot * Math.PI / 180;
      const fan = new THREE.Mesh(fanGeo(col, 7.5, 21 * Math.PI / 180, sel ? 0.6 : 0.42), fanMat);
      fan.position.y = 0.03; fan.renderOrder = 2;
      g.add(fan);
      const model = new THREE.Group();
      model.scale.setScalar(VIS);
      const topY = buildModel(model, c.tipe, col, c.riser) * VIS;
      g.add(model);
      const ring = new THREE.Mesh(G.ring, ringMat(col)); ring.position.y = 0.04; ring.renderOrder = 3; g.add(ring);
      if (sel) { const r2 = new THREE.Mesh(G.ringSel, ringMat(col)); r2.position.y = 0.04; r2.scale.setScalar(1.25); g.add(r2); }
      const hit = new THREE.Mesh(G.hit, hitMat); hit.position.y = 1.2; hit.scale.set(1, topY / 2.4 + 0.3, 1); hit.userData.i = i;
      g.add(hit);
      camLayer.add(g);

      const tag = document.createElement('div');
      tag.className = 'pk3-tag' + (sel ? ' is-sel' : '');
      tag.dataset.i = i;
      tag.tabIndex = 0;
      tag.setAttribute('role', 'button');
      tag.setAttribute('aria-label', c.label + ' · ' + c.tipe + (c.crew ? ' · ' + c.crew : ''));
      tag.style.setProperty('--c', col);
      // Kartu 2 baris: label kamera (tebal) di atas, nama operator (kecil) di bawah; garis kiri = warna tipe kamera
      tag.innerHTML = '<span></span>' + (c.crew ? '<em></em>' : '');
      tag.querySelector('span').textContent = c.label;
      if (c.crew) tag.querySelector('em').textContent = c.crew;
      labels.appendChild(tag);
      camObjs.push({ g, hit, i, topY, tag });
    });
    req();
  }

  /* ---------- Label zona (HTML, tajam di semua resolusi) ---------- */
  const zones = [['FOH', V(0, 2.7, FZ)], ['AREA PENONTON', V(0, 0.1, 29.5)]]
    .map(([t, p]) => { const d = document.createElement('div'); d.className = 'pk3-zone'; d.textContent = t; wrap.insertBefore(d, labels); return { d, p }; });

  /** Tinggi pijakan kamera: di atas dek panggung (diukur dari model stage16m: atas dek 1,51 m, X ±8,1, Z −3,6…6,55) atau lantai venue */
  function groundY(x, z) {
    return Math.abs(x) <= 8.1 && z >= -3.6 && z <= 6.55 ? 1.51 : 0;
  }

  /* ---------- Render sesuai kebutuhan ---------- */
  let raf = 0, tween = null, w0 = 0, h0 = 0;
  function req() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(t) {
    raf = 0;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    const pr = pixelRatio();
    if (pr !== renderer.getPixelRatio()) { renderer.setPixelRatio(pr); w0 = 0; }
    if (w !== w0 || h !== h0) { w0 = w; h0 = h; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    if (tween) {
      const k = Math.min(1, (t - tween.t0) / 650), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      view.pos.lerpVectors(tween.p0, tween.p1, e); view.tgt.lerpVectors(tween.q0, tween.q1, e);
      if (k >= 1) tween = null; else req();
    }
    cam.position.copy(view.pos); cam.lookAt(view.tgt);
    renderer.render(scene, cam);
    const v = V();
    camObjs.forEach(o => {
      v.set(o.g.position.x, o.g.position.y + o.topY + 0.35, o.g.position.z).project(cam);
      o.tag.style.transform = 'translate(' + ((v.x + 1) / 2 * w).toFixed(1) + 'px,' + ((1 - v.y) / 2 * h).toFixed(1) + 'px) translate(-50%,-100%)';
    });
    zones.forEach(z => {
      v.copy(z.p).project(cam);
      z.d.style.transform = 'translate(' + ((v.x + 1) / 2 * w).toFixed(1) + 'px,' + ((1 - v.y) / 2 * h).toFixed(1) + 'px) translate(-50%,-50%)';
    });
  }
  new ResizeObserver(req).observe(wrap);
  window.addEventListener('resize', req);   // zoom browser mengubah devicePixelRatio → render ulang tajam

  /* ---------- Interaksi: klik lantai = tambah, seret kamera = pindah, klik kamera = pilih ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floor = new THREE.Plane(V(0, 1, 0), 0);
  function setRay(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
  }
  const deck = new THREE.Plane(V(0, 1, 0), -1.51);
  function floorAt(ev) {   // titik pijak di bawah kursor: dek panggung bila kena, selain itu lantai venue
    setRay(ev);
    const d = V();
    if (ray.ray.intersectPlane(deck, d) && groundY(d.x, d.z) > 0) return d.setY(0);
    const p = V();
    return ray.ray.intersectPlane(floor, p) ? p : null;
  }
  function camAt(ev) {
    const t = ev.target.closest && ev.target.closest('.pk3-tag');
    if (t) return Number(t.dataset.i);
    setRay(ev);
    const hits = ray.intersectObjects(camObjs.map(o => o.hit), false);
    return hits.length ? hits[0].object.userData.i : -1;
  }
  let drag = null;
  wrap.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.pk3-tools')) return;
    if (ev.button === 2 || ev.button === 1 || ev.pointerType === 'touch' && touches.size) { beginNav(ev, true); return; }
    if (ev.button !== 0) return;
    const i = camAt(ev);
    if (i >= 0) {
      const p = floorAt(ev), c = S.cams[i];
      drag = { i, dx: p ? toX(c.x) - p.x : 0, dz: p ? toZ(c.y) - p.z : 0, moved: false, sx: ev.clientX, sy: ev.clientY };
      wrap.setPointerCapture(ev.pointerId);
      ev.preventDefault();
      return;
    }
    drag = { add: true, sx: ev.clientX, sy: ev.clientY };
    beginNav(ev);
  });
  wrap.addEventListener('pointermove', ev => {
    if (moveNav(ev)) return;
    if (!drag) { if (ev.pointerType === 'mouse' && !ev.target.closest('.pk3-tools')) wrap.style.cursor = camAt(ev) >= 0 ? 'pointer' : 'grab'; return; }
    if (drag.add || core.RO) return;   // lihat-saja: kamera tidak bisa dipindah
    if (!drag.moved && Math.abs(ev.clientX - drag.sx) + Math.abs(ev.clientY - drag.sy) < 4) return;
    drag.moved = true;
    wrap.style.cursor = 'grabbing';
    const p = floorAt(ev);
    if (!p) return;
    const q = toPlan(p.x + drag.dx, p.z + drag.dz), c = S.cams[drag.i];
    c.x = q.x; c.y = q.y;
    const o = camObjs.find(o => o.i === drag.i);
    if (o) { o.g.position.set(toX(c.x), groundY(toX(c.x), toZ(c.y)), toZ(c.y)); req(); }
  });
  wrap.addEventListener('pointerup', ev => {
    endNav(ev);
    if (!drag) return;
    const d = drag;
    drag = null;
    wrap.style.cursor = '';
    if (d.add) {
      if (!navMoved && Math.abs(ev.clientX - d.sx) + Math.abs(ev.clientY - d.sy) <= 6 && S.sel >= 0) core.select(-1);   // klik area kosong = lepas pilihan
      return;
    }
    if (d.moved) { core.render(); core.changed(); } else core.select(d.i === S.sel ? -1 : d.i);
  });
  wrap.addEventListener('pointercancel', ev => { endNav(ev); drag = null; });
  wrap.addEventListener('contextmenu', ev => ev.preventDefault());

  /* ---------- Freehand 3D: putar (seret), geser (klik kanan / Shift + seret / 2 jari), zoom (scroll / cubit) ---------- */
  const touches = new Map();   // pointerId → {x, y}
  let nav = null, navMoved = false;
  function freehand() {        // sudut pandang bebas: lepas tombol 3D / Samping / Atas & hentikan animasi
    tween = null;
    wrap.querySelectorAll('[data-view]').forEach(x => x.classList.remove('is-on'));
  }
  function beginNav(ev, pan) {
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    navMoved = false;
    if (touches.size === 2) { drag = null; nav = { pinch: true }; }
    else nav = { pan: !!pan || ev.shiftKey, x: ev.clientX, y: ev.clientY };
    try { wrap.setPointerCapture(ev.pointerId); } catch (e) {}
  }
  function moveNav(ev) {
    if (!nav || !touches.has(ev.pointerId)) return false;
    if (drag && !drag.add) return false;              // sedang menyeret kamera
    const prev = touches.get(ev.pointerId);
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (nav.pinch) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (nav.d) {
        dolly(nav.d / d);
        pan(mx - nav.mx, my - nav.my);
      }
      nav.d = d; nav.mx = mx; nav.my = my;
      navMoved = true;
      return true;
    }
    if (!navMoved && Math.abs(ev.clientX - nav.x) + Math.abs(ev.clientY - nav.y) < 5) return true;
    if (!navMoved) freehand();
    navMoved = true;
    wrap.style.cursor = 'grabbing';
    const dx = ev.clientX - prev.x, dy = ev.clientY - prev.y;
    if (nav.pan) pan(dx, dy); else orbit(dx, dy);
    return true;
  }
  function endNav(ev) {
    touches.delete(ev.pointerId);
    if (!touches.size) nav = null;
    else if (nav && nav.pinch) { const [p] = [...touches.values()]; nav = { pan: true, x: p.x, y: p.y }; navMoved = true; }
    if (!nav) wrap.style.cursor = '';
  }
  const sph = new THREE.Spherical();
  function orbit(dx, dy) {
    const off = V().subVectors(view.pos, view.tgt);
    sph.setFromVector3(off);
    sph.theta -= dx * 0.006;
    sph.phi = Math.min(1.53, Math.max(0.05, sph.phi - dy * 0.006));   // tidak bisa tembus ke bawah lantai
    off.setFromSpherical(sph);
    view.pos.copy(view.tgt).add(off);
    req();
  }
  function pan(dx, dy) {
    const dist = view.pos.distanceTo(view.tgt), h = wrap.clientHeight || 1;
    const k = 2 * dist * Math.tan(cam.fov * Math.PI / 360) / h;      // meter per piksel di titik fokus
    const right = V().setFromMatrixColumn(cam.matrix, 0).setY(0).normalize();
    const fwd = V().subVectors(view.tgt, view.pos).setY(0).normalize();
    const move = right.multiplyScalar(-dx * k).add(fwd.multiplyScalar(dy * k));
    view.pos.add(move); view.tgt.add(move);
    view.tgt.x = Math.max(-60, Math.min(60, view.tgt.x)); view.tgt.z = Math.max(-30, Math.min(70, view.tgt.z));
    req();
  }
  function dolly(f, toward) {
    const dist = view.pos.distanceTo(view.tgt), nd = Math.max(2.5, Math.min(220, dist * f)), r = nd / dist;
    if (toward) {   // zoom ke arah kursor: titik lantai di bawah kursor tetap di tempat
      view.tgt.sub(toward).multiplyScalar(r).add(toward);
      view.pos.sub(toward).multiplyScalar(r).add(toward);
      view.tgt.y = Math.max(0, view.tgt.y);
    } else {
      view.pos.sub(view.tgt).multiplyScalar(r).add(view.tgt);
    }
    req();
  }
  wrap.addEventListener('wheel', ev => {
    if (ev.target.closest('.pk3-tools')) return;
    ev.preventDefault();
    freehand();
    const d = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
    dolly(Math.exp(Math.max(-200, Math.min(200, d)) * 0.0015), floorAt(ev));
  }, { passive: false });

  // Klik dua kali di lantai = taruh kamera baru
  wrap.addEventListener('dblclick', ev => {
    if (core.RO || ev.target.closest('.pk3-tools') || camAt(ev) >= 0) return;
    const p = floorAt(ev);
    if (!p) return;
    const q = toPlan(p.x, p.z);
    core.addCam(q.x, q.y);
  });
  wrap.addEventListener('keydown', ev => {
    const t = ev.target.closest && ev.target.closest('.pk3-tag');
    if (t && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); core.select(Number(t.dataset.i)); }
  });
  wrap.querySelector('.pk3-tools').addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    const v = VIEWS[b.dataset.view];
    if (!v) return;
    wrap.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('is-on', x === b));
    tween = { t0: performance.now(), p0: view.pos.clone(), p1: v.pos.clone(), q0: view.tgt.clone(), q1: v.tgt.clone() };
    req();
  });

  /* =========================================================
     MODEL ASLI DARI SKETCHUP (dikonversi dari .dae → assets/models/*.bin.gz)
     - stage16m.bin.gz : panggung (vertex clustering 2,5 cm, objek < 8 cm dibuang, material sewarna digabung)
     - mojo.bin.gz     : modul barikade Mojo 4 m (2 panel @2 m), diulang sepanjang pit
     Format: u32 panjang JSON · JSON {bbox, groups[{color, opacity, metal, nv, ni, names}]} · per grup: Uint16×3 posisi (delta), Int32 indeks (delta)
     Panggung & barikade bawaan tetap tampil sampai model termuat (dan jadi cadangan bila gagal).
     ========================================================= */
  const modelUrl = name => new URL('../models/' + name + new URL(import.meta.url).search, import.meta.url).href;
  // Semua model yang sedang dimuat → layar loading (plot-kamera.js: .is-loading3d) baru dibuka setelah semuanya selesai,
  // supaya panggung/operator bawaan (versi lama) tidak sempat terlihat sebelum model asli muncul.
  const pendingModels = [];
  function loadModel(name) { const p = loadModelRaw(name); pendingModels.push(p); return p; }
  async function loadModelRaw(name) {
    const res = await fetch(modelUrl(name));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    let buf = await res.arrayBuffer();
    const mg = new Uint8Array(buf, 0, 2);
    if (mg[0] === 0x1f && mg[1] === 0x8b) {   // masih gzip (server tidak membukanya) → buka di browser
      if (!window.DecompressionStream) throw new Error('DecompressionStream tidak didukung');
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    const jl = new DataView(buf).getUint32(0, true);
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jl)));
    const [mn, mx] = meta.bbox;
    let off = 4 + jl;
    return meta.groups.map(g => {
      const P = new Uint16Array(buf, off, g.nv * 3); off += g.nv * 6; off += (4 - (off % 4)) % 4;
      const I = new Int32Array(buf, off, g.ni); off += g.ni * 4;
      const pos = new Float32Array(g.nv * 3), acc = [0, 0, 0];
      for (let i = 0; i < g.nv; i++) for (let a = 0; a < 3; a++) {
        acc[a] = (acc[a] + P[i * 3 + a]) & 0xffff;
        pos[i * 3 + a] = mn[a] + acc[a] / 65535 * (mx[a] - mn[a]);
      }
      const idx = new Uint32Array(g.ni); let pi = 0;
      for (let i = 0; i < g.ni; i++) { pi += I[i]; idx[i] = pi; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      const col = new THREE.Color().setRGB(g.color[0], g.color[1], g.color[2], THREE.SRGBColorSpace);
      const mesh = /fenc|mesh/i.test((g.names || []).join(' '));   // jaring (tekstur transparan) → tembus pandang
      const op = mesh ? 0.55 : g.opacity;
      const mat = new THREE.MeshStandardMaterial({ color: col, metalness: g.metal || mesh ? 0.85 : 0.1, roughness: g.metal || mesh ? 0.35 : 0.75,
        side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1 });
      return { geo, mat, cast: op >= 0.5, isMesh: mesh };
    });
  }

  /** Videotron kiri-kanan (layar 4 × 3 m di model panggung, X ±10,87…14,87, Y 3,63…6,63, muka Z 6,98) → logo Visual Production */
  function addVideotron() {
    const load = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL('../img/logo/' + n, import.meta.url).href; });
    load('logo-mark.png').then(mark => {
      const c = document.createElement('canvas');
      c.width = 1206; c.height = 900;   // rasio layar 4,02 × 3 m
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, c.height);
      g.addColorStop(0, '#141a2e'); g.addColorStop(1, '#06080f');
      x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
      // Hanya logo VP (tanpa tulisan), besar memenuhi layar
      const mh = c.height * 0.66, mw = mh * mark.width / mark.height;
      x.drawImage(mark, (c.width - mw) / 2, (c.height - mh) / 2, mw, mh);
      x.fillStyle = 'rgba(0,0,0,.22)';   // kisi piksel LED
      for (let i = 0; i < c.width; i += 5) x.fillRect(i, 0, 1, c.height);
      for (let j = 0; j < c.height; j += 5) x.fillRect(0, j, c.width, 1);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
      [-12.87, 12.87].forEach(cx => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(4.02, 3.02), mat);
        m.position.set(cx, 5.13, 7.0);
        scene.add(m);
      });
      req();
    }).catch(e => console.warn('Logo videotron gagal dimuat:', e));
  }

  /** Logo Visual Production rebah di lantai kiri & kanan FOH (gelap, opacity 50%), terbaca dari arah penonton */
  function addFloorLogos() {
    const load = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL('../img/logo/' + n, import.meta.url).href; });
    Promise.all([load('logo-mark.png'), load('logo.png')]).then(([mark, word]) => {
      const c = document.createElement('canvas');
      c.width = 2048; c.height = 1400;
      const x = c.getContext('2d');
      const mh = c.height * 0.52, mw = mh * mark.width / mark.height;
      x.drawImage(mark, (c.width - mw) / 2, c.height * 0.04, mw, mh);
      const sx = 390, sw = word.width - sx;   // potong ikon VP kecil di depan tulisan
      const w = c.width * 0.92, h = w * word.height / sw;
      x.drawImage(word, sx, 0, sw, word.height, (c.width - w) / 2, c.height * 0.67, w, h);
      x.globalCompositeOperation = 'source-in';   // logo putih → gelap supaya terlihat di lantai terang
      x.fillStyle = '#111827';
      x.fillRect(0, 0, c.width, c.height);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 16;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      const W = 13, geo = new THREE.PlaneGeometry(W, W * c.height / c.width);
      geo.rotateX(-Math.PI / 2);   // rebah; bagian atas logo mengarah ke panggung
      [-13.4, 13.4].forEach(cx => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(cx, 0.012, FZ);
        m.renderOrder = 1;
        scene.add(m);
      });
      req();
    }).catch(e => console.warn('Logo lantai gagal dimuat:', e));
  }
  addFloorLogos();

  // Operator + kamera tripod: dipusatkan di tapak, lensa menghadap −Z (arah bidik)
  loadModel('operator.bin.gz').then(parts => {
    const tmp = new THREE.Group();
    parts.forEach(p => { p.geo.userData.shared = true; tmp.add(new THREE.Mesh(p.geo, p.mat)); });
    const box = new THREE.Box3().setFromObject(tmp);
    // Versi tanpa riser: buang segitiga yang seluruhnya di bawah permukaan riser (y ≤ 0,72 m; dek riser di 0,70 m)
    const RISER_H = 0.70, cut = RISER_H + 0.02;
    const bare = parts.map(p => {
      const pos = p.geo.attributes.position, idx = p.geo.index.array, keep = [];
      for (let t = 0; t < idx.length; t += 3) {
        if (Math.max(pos.getY(idx[t]), pos.getY(idx[t + 1]), pos.getY(idx[t + 2])) > cut) keep.push(idx[t], idx[t + 1], idx[t + 2]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', pos); g.setAttribute('normal', p.geo.attributes.normal); g.setIndex(keep);
      g.userData.shared = true;
      return Object.assign({}, p, { geo: g });
    }).filter(p => p.geo.index.count);
    OPERATOR = { parts, bare, riserH: RISER_H, offset: new THREE.Vector3(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2),
                 rotY: Math.PI, height: box.max.y - box.min.y };
    update();
  }).catch(e => console.warn('Model operator gagal dimuat, pakai kamera bawaan:', e));

  // Panggung: dipusatkan di X, sisi depan di Z = 9 (barikade di Z = 10,2)
  loadModel('stage16m.bin.gz').then(parts => {
    const grp = new THREE.Group();
    parts.forEach(p => { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = p.cast; m.receiveShadow = true; grp.add(m); });
    const box = new THREE.Box3().setFromObject(grp);
    grp.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, 9.0 - box.max.z);
    scene.remove(stageProc);
    scene.add(grp);
    addVideotron();
    req();
  }).catch(e => console.warn('Model panggung gagal dimuat, pakai panggung bawaan:', e));

  // Barikade Mojo (rangka silver). Model = modul 4 m (2 panel @2 m, x 0–4): panel tegak di z = −0,53,
  // pelat injakan (sisi penonton) z −0,53…0, penyangga A-frame (sisi pit/dalam) z −1,08…−0,53.
  // Penempatan [x, z, sudut]: panel tepat di garis (x, z), pelat injakan menghadap "luar" = (sin θ, 0, cos θ).
  const MOJO_FULL = [], MOJO_HALF = [];
  for (let i = 0; i < 9; i++) MOJO_FULL.push([-16 + i * 4, BZ, 0]);               // depan panggung (pit), pelat ke penonton
  // Keliling area penonton (tertutup): depan diperpanjang ke X ±22, sisi kiri-kanan Z 10,2 → 32,2, belakang di Z 32,2.
  // Pelat injakan menghadap ke dalam (sisi penonton).
  const AX = 22, AZ = BZ + 22;
  [-21, -19, 19, 21].forEach(x => MOJO_HALF.push([x, BZ, 0]));                                   // depan, sambungan ke pit
  for (let z = BZ + 1; z < AZ; z += 2) { MOJO_HALF.push([-AX, z, Math.PI / 2]); MOJO_HALF.push([AX, z, -Math.PI / 2]); }   // kiri & kanan
  for (let x = -AX + 1; x < AX; x += 2) MOJO_HALF.push([x, AZ, Math.PI]);                         // belakang
  // Keliling FOH: kotak 8 × 6 m dari panel 2 m, menempel di sekitar meja FOH (5,5 × 4,3 m), keempat sisi tertutup rapat
  const FW = 4, FDp = 3;   // setengah lebar & setengah dalam
  [-3, -1, 1, 3].forEach(x => { MOJO_HALF.push([x, FZ - FDp, Math.PI]); MOJO_HALF.push([x, FZ + FDp, 0]); });   // depan & belakang
  [-2, 0, 2].forEach(z => { MOJO_HALF.push([-FW, FZ + z, -Math.PI / 2]); MOJO_HALF.push([FW, FZ + z, Math.PI / 2]); });   // kiri & kanan
  /** Ambil satu panel 2 m (segitiga dengan titik tengah x < 2) dari geometri modul */
  function halfGeo(geo) {
    const p = geo.attributes.position, idx = geo.index.array, keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      if ((p.getX(idx[t]) + p.getX(idx[t + 1]) + p.getX(idx[t + 2])) / 3 < 2) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', p);
    g.setAttribute('normal', geo.attributes.normal);
    g.setIndex(keep);
    return g;
  }
  loadModel('mojo.bin.gz').then(parts => {
    const silver = std(0xcfd3d9, 0.9, 0.3, { side: THREE.DoubleSide });
    const baseFull = new THREE.Matrix4().makeTranslation(-2, 0, 0.53);   // modul dipusatkan, panel di z = 0
    const baseHalf = new THREE.Matrix4().makeTranslation(-1, 0, 0.53);
    const m4b = new THREE.Matrix4(), r = new THREE.Matrix4();
    const grp = new THREE.Group();
    const place = (geo, mat, cast, list, base) => {
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z, a], i) => inst.setMatrixAt(i, m4b.makeTranslation(x, 0, z).multiply(r.makeRotationY(a)).multiply(base)));
      inst.castShadow = cast; inst.receiveShadow = true;
      grp.add(inst);
    };
    parts.forEach(p => {
      const mat = p.isMesh ? p.mat : silver;
      place(p.geo, mat, p.cast, MOJO_FULL, baseFull);
      const hg = halfGeo(p.geo);
      if (hg.index.count) place(hg, mat, p.cast, MOJO_HALF, baseHalf);
    });
    scene.remove(barProc);
    scene.add(grp);
    req();
  }).catch(e => console.warn('Model barikade gagal dimuat, pakai barikade bawaan:', e));

  // FOH (Event Technical Panel, SketchUp): dipusatkan di (0, FZ), di dalam lingkar Mojo
  loadModel('foh.bin.gz').then(parts => {
    const grp = new THREE.Group(), inner = new THREE.Group();
    parts.forEach(p => { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = p.cast; m.receiveShadow = true; inner.add(m); });
    inner.rotation.y = (window.PK3_FOH_ROT || 0) * Math.PI / 180;
    grp.add(inner);
    const box = new THREE.Box3().setFromObject(grp);
    inner.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, FZ - (box.min.z + box.max.z) / 2);
    scene.remove(fohProc);
    scene.add(grp);
    req();
  }).catch(e => console.warn('Model FOH gagal dimuat, pakai FOH bawaan:', e));
  /** Medium shot ke kamera i — selalu dari arah penonton (depan panggung), agak tinggi: operator di tengah,
      panggung terlihat di belakangnya, tidak tertutup truss/tiang meski kamera ada di atas/samping panggung. */
  function focus(i) {
    const c = S.cams[i];
    if (!c) return;
    const x = toX(c.x), z = toZ(c.y), y = groundY(x, z);
    const tgt = new THREE.Vector3(x, y + 1.6, z - 3);                    // operator, digeser sedikit ke arah panggung
    const pos = new THREE.Vector3(x * 0.8, y + 8.5, z + 19);            // dari penonton, sedikit ke tengah
    wrap.querySelectorAll('[data-view]').forEach(x => x.classList.remove('is-on'));
    tween = { t0: performance.now(), p0: view.pos.clone(), p1: pos, q0: view.tgt.clone(), q1: tgt };
    req();
  }
  /** Gambar denah untuk dicetak (SPK lembar 2): render sudut 3D utama pada W×H px, lalu label kamera
      (kartu 2 baris: CAM / operator) digambar langsung di atasnya → data URL JPEG. */
  function snap(W2, H2) {
    const keep = { pos: view.pos.clone(), tgt: view.tgt.clone(), pr: renderer.getPixelRatio() };
    tween = null;
    renderer.setPixelRatio(1);
    renderer.setSize(W2, H2, false);
    cam.aspect = W2 / H2; cam.updateProjectionMatrix();
    cam.position.copy(VIEWS.persp.pos); cam.lookAt(VIEWS.persp.tgt);
    renderer.render(scene, cam);
    const out = document.createElement('canvas');
    out.width = W2; out.height = H2;
    const g = out.getContext('2d');
    g.drawImage(canvas, 0, 0, W2, H2);
    const v = V(), k = W2 / 1000;   // skala huruf terhadap lebar gambar
    camObjs.forEach(o => {
      const c = S.cams[o.i];
      if (!c) return;
      v.set(o.g.position.x, o.g.position.y + o.topY + 0.35, o.g.position.z).project(cam);
      const px = (v.x + 1) / 2 * W2, py = (1 - v.y) / 2 * H2;
      const f1 = Math.round(13 * k), f2 = Math.round(11 * k), pad = 7 * k;
      g.font = '800 ' + f1 + 'px "Plus Jakarta Sans", sans-serif';
      const w1 = g.measureText(c.label).width;
      g.font = '600 ' + f2 + 'px "Plus Jakarta Sans", sans-serif';
      const name = c.crew || '', w2n = name ? g.measureText(name).width : 0;
      const bw = Math.max(w1, w2n) + pad * 2 + 3 * k, bh = (name ? f1 + f2 + 4 * k : f1) + pad * 1.4;
      const bx = px - bw / 2, by = py - bh - 8 * k;
      g.fillStyle = 'rgba(17,24,39,.18)'; g.fillRect(bx + 1, by + 2 * k, bw, bh);
      g.fillStyle = '#ffffff'; g.fillRect(bx, by, bw, bh);
      g.beginPath(); g.moveTo(px - 5 * k, by + bh); g.lineTo(px + 5 * k, by + bh); g.lineTo(px, by + bh + 6 * k); g.closePath(); g.fill();
      g.fillStyle = warna[c.tipe] || '#111827'; g.fillRect(bx, by, 3 * k, bh);
      g.fillStyle = '#111827'; g.textBaseline = 'top';
      g.font = '800 ' + f1 + 'px "Plus Jakarta Sans", sans-serif';
      g.fillText(c.label, bx + pad + 3 * k, by + pad * 0.7);
      if (name) {
        g.fillStyle = '#4b5563'; g.font = '600 ' + f2 + 'px "Plus Jakarta Sans", sans-serif';
        g.fillText(name, bx + pad + 3 * k, by + pad * 0.7 + f1 + 3 * k);
      }
    });
    const url = out.toDataURL('image/jpeg', 0.92);
    renderer.setPixelRatio(keep.pr); w0 = 0;           // kembalikan tampilan layar
    view.pos.copy(keep.pos); view.tgt.copy(keep.tgt);
    req();
    return url;
  }
  core.attach({ update, focus, snap });
  Promise.allSettled(pendingModels).then(() => requestAnimationFrame(() => { req(); requestAnimationFrame(() => core.ready()); }));

  /* =========================================================
     Tekstur (dibuat di kanvas — tanpa file gambar)
     ========================================================= */
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
  }
  function ledTex() {
    return canvasTex(1024, 460, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#1d2b6b'); g.addColorStop(0.45, '#5b2a86'); g.addColorStop(0.75, '#b8336a'); g.addColorStop(1, '#f08a4b');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      const r = x.createRadialGradient(w * 0.5, h * 0.55, 10, w * 0.5, h * 0.55, w * 0.42);
      r.addColorStop(0, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = r; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(0,0,0,.28)';
      for (let i = 0; i < w; i += 6) x.fillRect(i, 0, 1, h);
      for (let j = 0; j < h; j += 6) x.fillRect(0, j, w, 1);
    });
  }
  function meshTex() {
    const t = canvasTex(128, 128, (x, w, h) => {
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#000';
      for (let i = 0; i < w; i += 8) for (let j = 0; j < h; j += 8) x.fillRect(i + 2, j + 2, 4, 4);
    }, [10, 9]);
    t.colorSpace = THREE.NoColorSpace;
    return t;
  }
  function checkerTex() {
    return canvasTex(128, 128, (x, w, h) => {
      x.fillStyle = '#8d939b'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#c4c9d0'; x.lineWidth = 3;
      for (let i = 0; i < w; i += 16) for (let j = 0; j < h; j += 16) {
        x.beginPath();
        if ((i + j) / 16 % 2) { x.moveTo(i + 3, j + 5); x.lineTo(i + 13, j + 11); } else { x.moveTo(i + 3, j + 11); x.lineTo(i + 13, j + 5); }
        x.stroke();
      }
    }, [4, 3]);
  }
  function grilleTex() {
    return canvasTex(128, 64, (x, w, h) => {
      x.fillStyle = '#26282c'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#121315';
      for (let i = 1; i < w; i += 3) for (let j = 1; j < h; j += 3) x.fillRect(i, j, 1.4, 1.4);
    });
  }
  /** Lingkungan pantulan sederhana (ruang studio) untuk material logam */
  function envMap() {
    const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.BoxGeometry(30, 14, 30), new THREE.MeshBasicMaterial({ color: 0x9aa0a8, side: THREE.BackSide })));
    const L = (w, h, x, y, z, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i) }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    L(14, 14, 0, 6.9, 0, 5); L(10, 4, -14.9, 3, 0, 2.5); L(10, 4, 14.9, 3, 0, 1.8); L(10, 4, 0, 3, 14.9, 2.2); L(30, 3, 0, -6.9, 0, 0.25);
    const t = pm.fromScene(s, 0.04).texture;
    pm.dispose();
    return t;
  }
}
