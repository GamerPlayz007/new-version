// GRIDLOCK: CITY OPS — wave shooter in a night city. Hitscan rifle vs. sentinel drones.
import * as THREE from 'three';
import { store, callsign } from '../store.js';
import { sfx } from '../sfx.js';
import { makeRenderer, el, menu, keyInput, touchPad, disposeScene, canvasTex, skyDome, isTouch } from './common.js';

const CELL = 60, BLOCK = 44, HALF = 3; // 7x7 blocks, centre block is the plaza
const BOUND = (HALF + 0.5) * CELL + 6;
const EYE = 1.65, RAD = 0.45;
const TYPES = {
  scout: { hp: 50, speed: 12, r: 0.6, cd: 1.5, dmg: 6, pts: 100, color: 0x5dffb0, range: 13, bolt: 38 },
  sentinel: { hp: 100, speed: 7.5, r: 0.85, cd: 1.3, dmg: 9, pts: 150, color: 0xff4f5e, range: 18, bolt: 32 },
  heavy: { hp: 320, speed: 4.2, r: 1.35, cd: 2.1, dmg: 12, pts: 400, color: 0xffd23f, range: 24, bolt: 26, spread: 3 },
};

export function start(host, api) {
  const renderer = makeRenderer(host);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0b1250, 0.0085);
  scene.add(skyDome('#01020f', '#0b1a7a', '#ff4f5e'));
  const cam = new THREE.PerspectiveCamera(75, 1, 0.05, 1500);
  scene.add(cam);
  scene.add(new THREE.HemisphereLight(0x7c90ff, 0x2a1440, 1.15));
  const moon = new THREE.DirectionalLight(0xbfc8ff, 0.7); moon.position.set(60, 140, -40); scene.add(moon);

  // ---------- city ----------
  const boxes = []; // {x0,x1,z0,z1,h,cover}
  const facades = [0, 1, 2, 3].map(v => canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = '#0a0d2a'; x.fillRect(0, 0, w, h);
    const cols = ['#ffd9a0', '#9fe9ff', '#ff8fa0', '#ffd23f'];
    for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) {
      const lit = Math.random() < 0.3 + v * 0.06;
      x.fillStyle = lit ? cols[(v + (Math.random() < 0.2 ? 1 : 0)) % 4] : '#10163a';
      x.globalAlpha = lit ? 0.55 + Math.random() * 0.45 : 1;
      x.fillRect(c * 16 + 3, r * 16 + 4, 10, 9);
    }
    x.globalAlpha = 1;
  }, { repeat: true }));
  const sideMats = facades.map(t => new THREE.MeshStandardMaterial({ color: 0x8890c0, map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.7, metalness: 0.2 }));
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x0b0f33, roughness: 0.9 });
  const coverMat = new THREE.MeshStandardMaterial({ color: 0x1b2160, roughness: 0.6, metalness: 0.4, emissive: 0x050826 });
  const coverEdge = new THREE.LineBasicMaterial({ color: 0xffd23f });

  function building(cx, cz, w, d, h) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    // faces: 0..3 +x, 4..7 -x, 8..15 roof/floor, 16..23 +-z — scale UVs so windows keep their size
    for (let i = 0; i < 24; i++) {
      const face = Math.floor(i / 4);
      if (face === 2 || face === 3) continue;
      const sx = face < 2 ? d / 10 : w / 10;
      uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * h / 12);
    }
    g.clearGroups(); g.addGroup(0, 12, 0); g.addGroup(12, 12, 1); g.addGroup(24, 12, 0);
    const m = new THREE.Mesh(g, [sideMats[Math.floor(Math.random() * 4)], roofMat]);
    m.position.set(cx, h / 2, cz); scene.add(m);
    boxes.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, h });
    // rooftop beacon on tall ones
    if (h > 45) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4f5e })); b.position.set(cx, h + 1, cz); scene.add(b); beacons.push(b); }
    return m;
  }
  function cover(cx, cz, w, d, h) {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, coverMat); m.position.set(cx, h / 2, cz); scene.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), coverEdge); e.position.copy(m.position); scene.add(e);
    boxes.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, h, cover: true });
  }
  const beacons = [];
  const signWords = ['NULLSPACE', 'NOODLE 24H', 'HOTEL ZERO', 'ARC', 'GRIDLOCK', 'OPEN', 'SECTOR 7', 'KX-7'];
  const signs = [];
  for (let i = -HALF; i <= HALF; i++) for (let j = -HALF; j <= HALF; j++) {
    const cx = i * CELL, cz = j * CELL;
    if (i === 0 && j === 0) continue; // plaza
    const edge = Math.max(Math.abs(i), Math.abs(j)) === HALF;
    const hMul = edge ? 1.5 : 1;
    const r = Math.random();
    const H = () => (14 + Math.random() * 56) * hMul;
    if (r < 0.3) building(cx, cz, BLOCK, BLOCK, H());
    else if (r < 0.65) {
      const ax = Math.random() < 0.5;
      for (const s of [-1, 1]) ax ? building(cx + s * 11.25, cz, 21.5, BLOCK, H()) : building(cx, cz + s * 11.25, BLOCK, 21.5, H());
    } else for (const sx of [-1, 1]) for (const sz of [-1, 1]) building(cx + sx * 11.25, cz + sz * 11.25, 21.5, 21.5, H());
    // neon sign facing a street
    if (Math.random() < 0.55) {
      const word = signWords[Math.floor(Math.random() * signWords.length)];
      const col = ['#ffd23f', '#ff4f5e', '#5ce1ff', '#5dffb0'][Math.floor(Math.random() * 4)];
      const tex = canvasTex(512, 128, (x, w, h) => { x.fillStyle = 'rgba(3,6,31,.85)'; x.fillRect(0, 0, w, h); x.strokeStyle = col; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = col; x.font = '700 60px Michroma, Arial Black, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(word, w / 2, h / 2 + 3); });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      const side = Math.floor(Math.random() * 4), y = 8 + Math.random() * 8;
      const o = BLOCK / 2 + 0.15;
      if (side === 0) { s.position.set(cx, y, cz + o); }
      else if (side === 1) { s.position.set(cx, y, cz - o); s.rotation.y = Math.PI; }
      else if (side === 2) { s.position.set(cx + o, y, cz); s.rotation.y = Math.PI / 2; }
      else { s.position.set(cx - o, y, cz); s.rotation.y = -Math.PI / 2; }
      scene.add(s); signs.push({ s, ph: Math.random() * 10 });
    }
  }
  // plaza cover + street barricades
  for (const [x, z, w, d] of [[-9, -6, 6, 1.2], [9, 6, 6, 1.2], [-6, 10, 1.2, 6], [6, -10, 1.2, 6], [0, 0, 3, 3], [-14, 14, 3, 3], [14, -14, 3, 3]]) cover(x, z, w, d, x === 0 ? 2.4 : 1.3);
  for (let n = 0; n < 26; n++) {
    const a = Math.floor(Math.random() * 8) - 4, b = Math.floor(Math.random() * 7) - 3;
    const along = (Math.random() - 0.5) * 30;
    const sx = a * CELL + 30;
    if (Math.random() < 0.5) cover(sx + (Math.random() - 0.5) * 6, b * CELL + along, 2.2, 4.5, 1.4);
    else cover(b * CELL + along, sx + (Math.random() - 0.5) * 6, 4.5, 2.2, 1.4);
  }

  // ground
  const tile = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#05081f'; x.fillRect(0, 0, w, h);
    const b = w * BLOCK / CELL, o = (w - b) / 2;
    x.fillStyle = '#0d1240'; x.fillRect(o - 6, o - 6, b + 12, b + 12);
    x.strokeStyle = 'rgba(92,120,255,.5)'; x.lineWidth = 2; x.strokeRect(o - 6, o - 6, b + 12, b + 12);
    x.fillStyle = 'rgba(255,210,63,.55)';
    for (let i = 0; i < w; i += 22) { x.fillRect(i, 1, 11, 2); x.fillRect(1, i, 2, 11); }
  }, { repeat: true });
  const SPAN = CELL * (HALF * 2 + 3);
  tile.repeat.set(SPAN / CELL, SPAN / CELL); tile.offset.set(0.5, 0.5);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN), new THREE.MeshStandardMaterial({ map: tile, roughness: 0.85, metalness: 0.2 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  // plaza ring
  const plazaRing = new THREE.Mesh(new THREE.RingGeometry(17, 17.4, 64), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  plazaRing.rotation.x = -Math.PI / 2; plazaRing.position.y = 0.02; scene.add(plazaRing);
  // street lamps at intersections
  const ints = [];
  for (let a = -HALF - 1; a <= HALF; a++) for (let b = -HALF - 1; b <= HALF; b++) ints.push(new THREE.Vector2(a * CELL + 30, b * CELL + 30));
  const lampPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.15, 7, 6), new THREE.MeshStandardMaterial({ color: 0x1a1f45 }), ints.length);
  const lampHead = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.25, 1.6), new THREE.MeshBasicMaterial({ color: 0x9fe9ff }), ints.length);
  const mtx = new THREE.Matrix4();
  ints.forEach((p, i) => { mtx.makeTranslation(p.x + 7, 3.5, p.y + 7); lampPole.setMatrixAt(i, mtx); mtx.makeTranslation(p.x + 7, 7, p.y + 7); lampHead.setMatrixAt(i, mtx); });
  scene.add(lampPole, lampHead);
  // sky traffic
  const traffic = [];
  const carGeo = new THREE.BoxGeometry(1.6, 0.6, 3.6);
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(carGeo, new THREE.MeshBasicMaterial({ color: [0xff4f5e, 0xffd23f, 0x9fe9ff][i % 3] }));
    const alongX = i % 2 === 0, lane = (Math.floor(Math.random() * 8) - 4) * CELL + 30, h = 70 + (i % 5) * 8;
    m.position.set(alongX ? (Math.random() - 0.5) * 500 : lane, h, alongX ? lane : (Math.random() - 0.5) * 500);
    if (alongX) m.rotation.y = Math.PI / 2;
    scene.add(m); traffic.push({ m, alongX, v: (Math.random() < 0.5 ? -1 : 1) * (25 + Math.random() * 25) });
  }

  // ---------- collision helpers ----------
  function rayBox(ox, oy, oz, dx, dy, dz, b, tmax) {
    let t0 = 0, t1 = tmax;
    const ax = [[ox, dx, b.x0, b.x1], [oy, dy, 0, b.h], [oz, dz, b.z0, b.z1]];
    for (const [o, d, lo, hi] of ax) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return Infinity; continue; }
      let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return Infinity;
    }
    return t0;
  }
  function blocked(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
    for (const bx of boxes) if (rayBox(a.x, a.y, a.z, dx / L, dy / L, dz / L, bx, L) < L) return true;
    return false;
  }
  function pushOut(p, r, feetY, top = 999) {
    let ground = 0;
    for (const b of boxes) {
      if (feetY >= b.h - 0.45 && b.h < 3) { // can stand on low cover
        if (p.x > b.x0 - r * 0.5 && p.x < b.x1 + r * 0.5 && p.z > b.z0 - r * 0.5 && p.z < b.z1 + r * 0.5) ground = Math.max(ground, b.h);
        continue;
      }
      if (feetY > b.h || top < 0) continue;
      const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
        else { // inside: push along the smallest axis
          const pen = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z]; const m = Math.min(...pen);
          if (m === pen[0]) p.x = b.x0 - r; else if (m === pen[1]) p.x = b.x1 + r; else if (m === pen[2]) p.z = b.z0 - r; else p.z = b.z1 + r;
        }
      }
    }
    p.x = Math.max(-BOUND, Math.min(BOUND, p.x)); p.z = Math.max(-BOUND, Math.min(BOUND, p.z));
    return ground;
  }
  const inBox = p => boxes.some(b => p.y < b.h && p.y > 0 && p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1);

  // ---------- weapon ----------
  const gun = new THREE.Group(); cam.add(gun);
  const gMat = new THREE.MeshStandardMaterial({ color: 0x3a4290, metalness: 0.35, roughness: 0.45, emissive: 0x1a2268 });
  const gGlow = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  const addG = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; gun.add(m); return m; };
  addG(new THREE.BoxGeometry(0.11, 0.14, 0.55), gMat, 0, 0, 0);
  addG(new THREE.CylinderGeometry(0.03, 0.035, 0.42, 10), gMat, 0, 0.02, -0.45, Math.PI / 2);
  addG(new THREE.BoxGeometry(0.09, 0.2, 0.09), gMat, 0, -0.14, 0.12, 0.3);
  addG(new THREE.BoxGeometry(0.08, 0.16, 0.12), gMat, 0, -0.12, -0.12, -0.1);
  addG(new THREE.BoxGeometry(0.06, 0.05, 0.16), gMat, 0, 0.1, -0.02);
  addG(new THREE.BoxGeometry(0.115, 0.02, 0.4), gGlow, 0, 0.035, -0.02);
  const ammoBar = addG(new THREE.BoxGeometry(0.02, 0.02, 0.3), new THREE.MeshBasicMaterial({ color: 0x5dffb0 }), 0.062, -0.02, -0.02);
  const muzzle = addG(new THREE.PlaneGeometry(0.35, 0.35), new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 0.02, -0.7);
  const flashLight = new THREE.PointLight(0xffc870, 0, 12); flashLight.position.set(0, 0, -0.8); gun.add(flashLight);
  const GUN_REST = new THREE.Vector3(0.24, -0.24, -0.5);
  gun.position.copy(GUN_REST);
  gun.traverse(o => { if (o.material) { o.renderOrder = 10; } });

  // tracers, sparks
  const tracers = [];
  const tracerMat = new THREE.LineBasicMaterial({ color: 0xffe6a0, transparent: true });
  function tracer(a, b) {
    const g = new THREE.BufferGeometry().setFromPoints([a, b]);
    const l = new THREE.Line(g, tracerMat.clone()); scene.add(l); tracers.push({ l, t: 0 });
  }
  const SP = 500, spPos = new Float32Array(SP * 3), spCol = new Float32Array(SP * 3), sparks = [];
  for (let i = 0; i < SP; i++) sparks.push({ life: 0, p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(), c: new THREE.Color() });
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3)); spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  const spPts = new THREE.Points(spGeo, new THREE.PointsMaterial({ size: 0.25, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  spPts.frustumCulled = false; scene.add(spPts);
  let spHead = 0;
  function burst(pos, color, n = 12, speed = 6) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const s = sparks[spHead]; spHead = (spHead + 1) % SP;
      s.life = 0.35 + Math.random() * 0.4; s.p.copy(pos);
      s.v.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      s.c.copy(c);
    }
  }

  // ---------- enemies ----------
  const drones = [], bolts = [], pickups = [];
  const boltGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const droneBody = new THREE.MeshStandardMaterial({ color: 0x14172a, metalness: 0.8, roughness: 0.3 });
  function spawnDrone(type, pos) {
    const T = TYPES[type];
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(T.r, 18, 14), droneBody); g.add(body);
    const ringMat = new THREE.MeshBasicMaterial({ color: T.color });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(T.r * 1.45, T.r * 0.09, 6, 28), ringMat); ring.rotation.x = Math.PI / 2; g.add(ring);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(T.r * 0.32, 10, 8), ringMat); eye.position.z = T.r * 0.85; g.add(eye);
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(T.r * 0.12, T.r * 0.9, T.r * 0.7), droneBody); f.position.x = s * T.r * 1.1; g.add(f); }
    g.position.copy(pos); scene.add(g);
    drones.push({ type, T, g, ring, ringMat, hp: T.hp, cd: T.cd * (0.6 + Math.random()), strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 2, wp: null, hover: 2.6 + Math.random() * 2.4, ph: Math.random() * 6, flash: 0, losT: 0, los: false });
  }

  // ---------- player ----------
  const P = { pos: new THREE.Vector3(0, 0, 8), vel: new THREE.Vector3(), vy: 0, yaw: Math.PI, pitch: 0, hp: 100, grounded: true };
  let ammo = 30, reloadT = 0, fireT = 0, recoil = 0, spread = 0, bob = 0;
  let score = 0, kills = 0, shots = 0, hits = 0, wave = 0, waveQueue = [], spawnT = 0, breakT = 0, dmgFlash = 0;

  // ---------- HUD ----------
  const hud = el('div', 'ghud', null, host);
  const vign = el('div', '', null, hud); vign.style.cssText = 'position:absolute;inset:0;box-shadow:inset 0 0 160px 40px rgba(255,79,94,.85);opacity:0;transition:opacity .1s';
  const cross = el('div', '', `<i></i><i></i><i></i><i></i>`, hud);
  cross.style.cssText = 'position:absolute;left:50%;top:50%;width:0;height:0';
  const cl = [...cross.querySelectorAll('i')];
  cl.forEach((i, n) => { i.style.cssText = `position:absolute;background:#e8ecff;box-shadow:0 0 2px #000;${n < 2 ? 'width:2px;height:9px;left:-1px' : 'height:2px;width:9px;top:-1px'}`; });
  const hitm = el('div', '', '', hud); hitm.style.cssText = 'position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-11px;opacity:0;background:linear-gradient(45deg,transparent 45%,#fff 45% 55%,transparent 55%),linear-gradient(-45deg,transparent 45%,#fff 45% 55%,transparent 55%);-webkit-mask:radial-gradient(circle,transparent 5px,#000 6px);mask:radial-gradient(circle,transparent 5px,#000 6px)';
  const dirInd = el('div', '', '', hud); dirInd.style.cssText = 'position:absolute;left:50%;top:50%;width:220px;height:220px;margin:-110px;border-radius:50%;border:4px solid transparent;border-top-color:#ff4f5e;opacity:0;transition:opacity .3s';
  el('div', 'tl', `<div class="label">WAVE</div><div class="big num" id="f-wave">1</div><div class="label" style="margin-top:8px">SCORE</div><div class="num" id="f-score" style="font-size:1.4rem">0</div><div class="label" id="f-left" style="margin-top:6px"></div>`, hud);
  const tr = el('div', 'tr', '', hud);
  const radar = el('canvas', '', null, tr); radar.width = 280; radar.height = 280; radar.style.cssText = `width:${isTouch ? 100 : 140}px;height:${isTouch ? 100 : 140}px;display:block;margin-left:auto`;
  const feed = el('div', '', '', tr); feed.style.cssText = 'margin-top:8px;font-size:.72rem;line-height:1.7;color:var(--mute)';
  el('div', 'bl', `<div class="label">HULL</div><div style="width:${isTouch ? 140 : 220}px;height:10px;border:1px solid var(--line);margin-top:6px;${isTouch ? 'margin-bottom:96px' : ''}"><i id="f-hp" style="display:block;height:100%;background:var(--mint);transform-origin:0;transition:transform .15s"></i></div>`, hud);
  el('div', 'br', `<div class="big num"><span id="f-ammo">30</span><small style="font-size:.4em;color:var(--mute)"> / 30</small></div><div class="label" id="f-reload" style="margin-top:6px">${isTouch ? '' : 'R to reload'}</div>`, hud).style.marginBottom = isTouch ? '96px' : '';
  const center = el('div', 'center', '', hud); center.style.fontSize = 'clamp(1.6rem,5vw,3.4rem)';
  const $h = id => hud.querySelector('#' + id);
  const exitBtn = el('button', 'gx', isTouch ? 'Pause' : 'Esc · Pause', host); exitBtn.type = 'button';
  exitBtn.addEventListener('click', () => pause());
  let centerT = 0;
  const say = (t, s = 1.6) => { center.textContent = t; centerT = s; };
  function feedLine(t) { const d = document.createElement('div'); d.textContent = t; feed.prepend(d); while (feed.children.length > 4) feed.lastChild.remove(); setTimeout(() => d.remove(), 4000); }

  // ---------- input ----------
  const kb = keyInput();
  const canvas = renderer.domElement;
  let locked = false, lockFailed = false, mouseDown = false, wantLock = false;
  const tp = touchPad(host, [{ id: 'jump', label: 'JUMP', side: 'r' }, { id: 'reload', label: 'RELOAD', side: 'r' }, { id: 'fire', label: 'FIRE', side: 'r' }]);
  function lock() {
    if (isTouch || lockFailed) return;
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { lockFailed = true; }); } catch { lockFailed = true; }
  }
  const onLockChange = () => {
    const was = locked; locked = document.pointerLockElement === canvas;
    if (was && !locked && state === 'play') pause();
  };
  document.addEventListener('pointerlockchange', onLockChange);
  document.addEventListener('pointerlockerror', () => { lockFailed = true; });
  const onMove = e => {
    if (state !== 'play') return;
    if (!locked && !lockFailed && !isTouch) return;
    if (isTouch) return;
    P.yaw -= e.movementX * 0.0022; P.pitch -= e.movementY * 0.0022;
    P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch));
  };
  addEventListener('mousemove', onMove);
  canvas.addEventListener('mousedown', e => { if (state !== 'play') return; if (!locked) lock(); if (e.button === 0) mouseDown = true; });
  const onUp = e => { if (e.button === 0) mouseDown = false; };
  addEventListener('mouseup', onUp);
  // touch: left side = move stick, right side = look
  const stick = { id: null, x: 0, y: 0, dx: 0, dy: 0 }, look = { id: null, x: 0, y: 0 };
  canvas.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.4 && stick.id == null) Object.assign(stick, { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 });
      else if (look.id == null) Object.assign(look, { id: t.identifier, x: t.clientX, y: t.clientY });
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) { stick.dx = Math.max(-1, Math.min(1, (t.clientX - stick.x) / 50)); stick.dy = Math.max(-1, Math.min(1, (t.clientY - stick.y) / 50)); }
      if (t.identifier === look.id) { P.yaw -= (t.clientX - look.x) * 0.005; P.pitch = Math.max(-1.4, Math.min(1.4, P.pitch - (t.clientY - look.y) * 0.005)); look.x = t.clientX; look.y = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', e => { for (const t of e.changedTouches) { if (t.identifier === stick.id) { stick.id = null; stick.dx = stick.dy = 0; } if (t.identifier === look.id) look.id = null; } });

  // ---------- game flow ----------
  let state = 'menu', ui = null, raf = 0, last = performance.now();
  function begin() {
    ui?.close(); ui = null;
    drones.splice(0).forEach(d => killMesh(d.g));
    bolts.splice(0).forEach(b => killMesh(b.m));
    pickups.splice(0).forEach(p => killMesh(p.m));
    Object.assign(P, { vy: 0, yaw: Math.PI, pitch: 0, hp: 100 }); P.pos.set(0, 0, 8); P.vel.set(0, 0, 0);
    ammo = 30; reloadT = 0; score = 0; kills = 0; shots = 0; hits = 0; wave = 0; waveQueue = []; breakT = 1.2;
    state = 'play'; last = performance.now(); lock();
    say('HOLD THE PLAZA', 2);
  }
  function pause() {
    if (state !== 'play') return;
    state = 'paused'; mouseDown = false;
    if (document.pointerLockElement) document.exitPointerLock();
    ui = menu(host, { title: 'Paused', body: controlsHTML(), buttons: [['Resume', resume], ['Restart', begin, true], ['Exit to hub', () => api.exit(), true]] });
  }
  function resume() { ui?.close(); ui = null; state = 'play'; last = performance.now(); lock(); }
  function gameOver() {
    state = 'over'; mouseDown = false;
    if (document.pointerLockElement) document.exitPointerLock();
    const best = store.get('fpsBest', 0), isBest = score > best;
    if (isBest) store.set('fpsBest', score);
    store.set('fpsGames', store.get('fpsGames', 0) + 1);
    const acc = shots ? Math.round(hits / shots * 100) : 0;
    ui = menu(host, {
      title: 'Hull breached',
      body: `<table><tr><td>Score</td><td>${score.toLocaleString()}${isBest ? ' · new best' : ''}</td></tr><tr><td>Wave reached</td><td>${wave}</td></tr><tr><td>Drones down</td><td>${kills}</td></tr><tr><td>Accuracy</td><td>${acc}%</td></tr></table><p>${esc(callsign())}, your best is posted to the season board.</p>`,
      buttons: [['Deploy again', begin], ['Exit to hub', () => api.exit(), true]],
    });
  }
  function killMesh(m) { scene.remove(m); m.traverse(o => { if (o.geometry && o.geometry !== boltGeo) o.geometry.dispose(); }); }

  function nextWave() {
    wave++;
    const n = 3 + wave * 2;
    waveQueue = [];
    for (let i = 0; i < n; i++) waveQueue.push(wave >= 3 && i % 6 === 5 ? 'heavy' : wave >= 2 && i % 3 === 1 ? 'scout' : 'sentinel');
    if (wave >= 5) waveQueue.push('heavy');
    spawnT = 0.5;
    say(`WAVE ${wave}`, 1.8); sfx.beep(440, 0.25, 'triangle'); setTimeout(() => sfx.beep(660, 0.3, 'triangle'), 180);
  }
  function spawnPoint() {
    const far = ints.filter(p => Math.hypot(p.x - P.pos.x, p.y - P.pos.z) > 75);
    const p = far[Math.floor(Math.random() * far.length)] || ints[0];
    return new THREE.Vector3(p.x, 4, p.y);
  }

  function shoot() {
    fireT = 0.095; ammo--; shots++;
    recoil += 0.02; sfx.shot();
    muzzle.material.opacity = 1; muzzle.rotation.z = Math.random() * 3; flashLight.intensity = 6;
    gun.position.z = GUN_REST.z + 0.06;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const s = spread + 0.004;
    dir.x += (Math.random() - 0.5) * s * 2; dir.y += (Math.random() - 0.5) * s * 2; dir.z += (Math.random() - 0.5) * s * 2; dir.normalize();
    const o = cam.position;
    let best = 250, hitD = null;
    for (const b of boxes) { const t = rayBox(o.x, o.y, o.z, dir.x, dir.y, dir.z, b, best); if (t < best) best = t; }
    if (dir.y < 0) { const t = -o.y / dir.y; if (t < best) best = t; }
    for (const d of drones) {
      const c = d.g.position, oc = new THREE.Vector3().subVectors(o, c);
      const bq = oc.dot(dir), cq = oc.lengthSq() - (d.T.r * 1.25) ** 2, disc = bq * bq - cq;
      if (disc < 0) continue;
      const t = -bq - Math.sqrt(disc);
      if (t > 0 && t < best) { best = t; hitD = d; }
    }
    const hp = o.clone().addScaledVector(dir, best);
    const mz = new THREE.Vector3(); muzzle.getWorldPosition(mz);
    tracer(mz, hp);
    if (hitD) {
      hits++; hitD.hp -= 25; hitD.flash = 0.08; hitm.style.opacity = 1; hitm._t = 0.12; sfx.hit();
      burst(hp, hitD.T.color, 8, 5);
      if (hitD.hp <= 0) destroy(hitD);
    } else if (best < 250) burst(hp, 0xffd9a0, 6, 4);
  }
  function destroy(d) {
    drones.splice(drones.indexOf(d), 1);
    burst(d.g.position, d.T.color, 40, 12); burst(d.g.position, 0xffffff, 16, 8);
    sfx.boom(0.5);
    kills++; const pts = d.T.pts + wave * 10; score += pts;
    feedLine(`${d.type.toUpperCase()} down  +${pts}`);
    if (Math.random() < 0.18 || d.type === 'heavy') dropHealth(d.g.position);
    killMesh(d.g);
  }
  const hpMat = new THREE.MeshBasicMaterial({ color: 0x5dffb0 });
  function dropHealth(pos) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.28), hpMat), new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.9, 0.28), hpMat));
    g.position.set(pos.x, 1.2, pos.z); scene.add(g); pickups.push({ m: g, t: 20 });
  }
  function hurt(dmg, from) {
    P.hp -= dmg; dmgFlash = 0.5; sfx.hurt();
    const a = Math.atan2(from.x - P.pos.x, from.z - P.pos.z);
    dirInd.style.transform = `rotate(${(P.yaw - a + Math.PI) * 180 / Math.PI}deg)`; dirInd.style.opacity = 1; dirInd._t = 0.8;
    if (P.hp <= 0) { P.hp = 0; gameOver(); }
  }

  const tmp = new THREE.Vector3(), eyeV = new THREE.Vector3();
  function updatePlayer(dt) {
    // look keys (fallback for no pointer lock)
    const lk = 2.2 * dt;
    if (kb.has('ArrowLeft')) P.yaw += lk; if (kb.has('ArrowRight')) P.yaw -= lk;
    if (kb.has('ArrowUp')) P.pitch = Math.min(1.4, P.pitch + lk * 0.7); if (kb.has('ArrowDown')) P.pitch = Math.max(-1.4, P.pitch - lk * 0.7);
    let f = (kb.has('KeyW') ? 1 : 0) - (kb.has('KeyS') ? 1 : 0) - stick.dy;
    let s = (kb.has('KeyD') ? 1 : 0) - (kb.has('KeyA') ? 1 : 0) + stick.dx;
    const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
    const sprint = kb.has('ShiftLeft', 'ShiftRight') && f > 0;
    const sp = sprint ? 12 : 7.5;
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
    const wx = (fx * f + rx * s) * sp, wz = (fz * f + rz * s) * sp;
    const k = 1 - Math.exp(-dt * (P.grounded ? 14 : 3));
    P.vel.x += (wx - P.vel.x) * k; P.vel.z += (wz - P.vel.z) * k;
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
    if ((kb.hit('Space') || tp.jump) && P.grounded) { P.vy = 7.8; P.grounded = false; }
    P.vy -= 22 * dt; P.pos.y += P.vy * dt;
    const g = pushOut(P.pos, RAD, P.pos.y, P.pos.y + 1.8);
    if (P.pos.y <= g) { P.pos.y = g; P.vy = 0; P.grounded = true; } else P.grounded = P.pos.y - g < 0.05;
    const moving = Math.hypot(P.vel.x, P.vel.z);
    bob += dt * moving * (sprint ? 1.1 : 1.4);
    // weapon
    fireT -= dt; recoil *= Math.exp(-dt * 12);
    spread += ((moving > 1 ? 0.014 : 0.002) + (P.grounded ? 0 : 0.02) + recoil * 0.4 - spread) * Math.min(1, dt * 10);
    if ((kb.hit('KeyR') || tp.reload) && ammo < 30 && reloadT <= 0) startReload();
    if (reloadT > 0) { reloadT -= dt; if (reloadT <= 0) { ammo = 30; } }
    if ((mouseDown || tp.fire || kb.has('KeyF')) && fireT <= 0 && reloadT <= 0) { if (ammo > 0) shoot(); else { startReload(); } }
    // camera
    cam.position.set(P.pos.x, P.pos.y + EYE + Math.sin(bob * 2) * 0.04 * Math.min(1, moving / 6), P.pos.z);
    cam.rotation.set(P.pitch + recoil, P.yaw, 0, 'YXZ');
    const reloadDip = reloadT > 0 ? Math.sin(Math.min(1, (1.5 - reloadT) / 1.5) * Math.PI) : 0;
    gun.position.x += (GUN_REST.x + Math.cos(bob) * 0.012 * Math.min(1, moving / 6) - gun.position.x) * Math.min(1, dt * 14);
    gun.position.y += (GUN_REST.y + Math.abs(Math.sin(bob)) * 0.012 * Math.min(1, moving / 6) - reloadDip * 0.18 - gun.position.y) * Math.min(1, dt * 14);
    gun.position.z += (GUN_REST.z - gun.position.z) * Math.min(1, dt * 16);
    gun.rotation.x = reloadDip * 0.7; gun.rotation.z = reloadDip * 0.3;
    muzzle.material.opacity *= Math.exp(-dt * 40); flashLight.intensity *= Math.exp(-dt * 40);
    ammoBar.scale.z = Math.max(0.01, ammo / 30); ammoBar.position.z = -0.02 + (1 - ammo / 30) * 0.15;
    ammoBar.material.color.setHex(ammo <= 8 ? 0xff4f5e : 0x5dffb0);
  }
  function startReload() { if (reloadT > 0) return; reloadT = 1.5; sfx.beep(300, 0.08, 'square', 0.15); setTimeout(() => sfx.beep(500, 0.08, 'square', 0.15), 1100); }

  const groundIdx = v => Math.round((v - 30) / CELL) * CELL + 30;
  function updateDrones(dt, t) {
    eyeV.set(P.pos.x, P.pos.y + 1.3, P.pos.z);
    for (const d of drones) {
      const p = d.g.position, T = d.T;
      d.losT -= dt;
      if (d.losT <= 0) { d.losT = 0.25 + Math.random() * 0.15; d.los = !blocked(p, eyeV); }
      const dx = P.pos.x - p.x, dz = P.pos.z - p.z, dist = Math.hypot(dx, dz) || 1;
      let mx = 0, mz = 0;
      if (d.los) {
        d.wp = null;
        const want = T.range;
        const radial = dist > want + 3 ? 1 : dist < want - 4 ? -0.8 : 0;
        d.strafeT -= dt; if (d.strafeT <= 0) { d.strafe *= -1; d.strafeT = 1.5 + Math.random() * 2; }
        mx = dx / dist * radial + (-dz / dist) * d.strafe * 0.7;
        mz = dz / dist * radial + (dx / dist) * d.strafe * 0.7;
        d.cd -= dt;
        if (d.cd <= 0 && dist < 55 && state === 'play') { d.cd = T.cd * (0.75 + Math.random() * 0.5); fire(d, dist); }
      } else {
        // route along the street grid toward the player
        if (!d.wp || Math.hypot(d.wp.x - p.x, d.wp.y - p.z) < 3) {
          const gx = groundIdx(p.x), gz = groundIdx(p.z);
          const onX = Math.abs(p.z - gz) < 8, onZ = Math.abs(p.x - gx) < 8;
          const tx = groundIdx(P.pos.x), tz = groundIdx(P.pos.z);
          if (onX && onZ) { // at an intersection: step one cell toward the player
            const ex = tx - gx, ez = tz - gz;
            if (Math.abs(ex) >= Math.abs(ez) && ex !== 0) d.wp = new THREE.Vector2(gx + Math.sign(ex) * CELL, gz);
            else if (ez !== 0) d.wp = new THREE.Vector2(gx, gz + Math.sign(ez) * CELL);
            else d.wp = new THREE.Vector2(P.pos.x, P.pos.z);
          } else if (onX) d.wp = new THREE.Vector2(Math.abs(P.pos.x - p.x) < CELL && Math.abs(P.pos.z - p.z) < 10 ? P.pos.x : groundIdx(p.x + Math.sign(dx) * 29), gz);
          else if (onZ) d.wp = new THREE.Vector2(gx, Math.abs(P.pos.z - p.z) < CELL && Math.abs(P.pos.x - p.x) < 10 ? P.pos.z : groundIdx(p.z + Math.sign(dz) * 29));
          else d.wp = new THREE.Vector2(P.pos.x, P.pos.z); // open plaza
          d.wp.x = Math.max(-BOUND + 4, Math.min(BOUND - 4, d.wp.x)); d.wp.y = Math.max(-BOUND + 4, Math.min(BOUND - 4, d.wp.y));
        }
        const wx = d.wp.x - p.x, wz = d.wp.y - p.z, wl = Math.hypot(wx, wz) || 1;
        mx = wx / wl; mz = wz / wl;
      }
      // separation
      for (const o of drones) {
        if (o === d) continue;
        const ox = p.x - o.g.position.x, oz = p.z - o.g.position.z, od = Math.hypot(ox, oz);
        if (od < 4 && od > 0) { mx += ox / od * (4 - od) * 0.4; mz += oz / od * (4 - od) * 0.4; }
      }
      p.x += mx * T.speed * dt; p.z += mz * T.speed * dt;
      pushOut(p, T.r + 0.3, p.y - T.r);
      p.y += (d.hover + Math.sin(t * 2 + d.ph) * 0.35 - p.y) * Math.min(1, dt * 2);
      d.g.rotation.y = Math.atan2(dx, dz);
      d.ring.rotation.z = t * 3;
      d.flash = Math.max(0, d.flash - dt);
      d.ringMat.color.setHex(d.flash > 0 ? 0xffffff : T.color);
    }
  }
  function fire(d, dist) {
    const p = d.g.position, T = d.T;
    const lead = dist / T.bolt * 0.55;
    const aim = new THREE.Vector3(P.pos.x + P.vel.x * lead, P.pos.y + 1.2, P.pos.z + P.vel.z * lead);
    const n = T.spread || 1;
    for (let i = 0; i < n; i++) {
      const dir = aim.clone().sub(p).normalize();
      dir.x += (Math.random() - 0.5) * 0.05 + (i - (n - 1) / 2) * 0.08; dir.y += (Math.random() - 0.5) * 0.03; dir.normalize();
      const m = new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ color: T.color }));
      m.position.copy(p).addScaledVector(dir, T.r + 0.3); m.scale.set(1, 1, 3); m.lookAt(m.position.clone().add(dir));
      scene.add(m); bolts.push({ m, v: dir.multiplyScalar(T.bolt), dmg: T.dmg, life: 4, from: p.clone() });
    }
    if (dist < 40) sfx.beep(T === TYPES.heavy ? 180 : 320, 0.08, 'sawtooth', 0.08);
  }
  function updateBolts(dt) {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]; b.life -= dt;
      b.m.position.addScaledVector(b.v, dt);
      const q = b.m.position;
      // distance to player capsule
      const cy = Math.max(P.pos.y + 0.3, Math.min(P.pos.y + 1.6, q.y));
      const hitP = (q.x - P.pos.x) ** 2 + (q.z - P.pos.z) ** 2 + (q.y - cy) ** 2 < 0.55 ** 2;
      if (hitP && state === 'play') { hurt(b.dmg, b.from); }
      if (hitP || b.life <= 0 || q.y < 0 || inBox(q)) { if (!hitP) burst(q, b.m.material.color, 5, 3); killMesh(b.m); b.m.material.dispose(); bolts.splice(i, 1); }
    }
  }

  function drawRadar() {
    const c = radar.getContext('2d'), R = 140, S = R / 70;
    c.clearRect(0, 0, 280, 280);
    c.fillStyle = 'rgba(3,6,31,.6)'; c.beginPath(); c.arc(R, R, R - 2, 0, 7); c.fill();
    c.strokeStyle = 'rgba(150,170,255,.3)'; c.lineWidth = 2; for (const r of [R / 3, (R * 2) / 3, R - 3]) { c.beginPath(); c.arc(R, R, r, 0, 7); c.stroke(); }
    const cs = Math.cos(P.yaw), sn = Math.sin(P.yaw);
    const plot = (x, z, col, r) => {
      const dx = x - P.pos.x, dz = z - P.pos.z;
      const rx = dx * cs - dz * sn, rz = dx * sn + dz * cs;
      let px = rx * S, py = rz * S; const l = Math.hypot(px, py); if (l > R - 8) { px *= (R - 8) / l; py *= (R - 8) / l; }
      c.fillStyle = col; c.beginPath(); c.arc(R + px, R + py, r, 0, 7); c.fill();
    };
    pickups.forEach(p => plot(p.m.position.x, p.m.position.z, '#5dffb0', 5));
    drones.forEach(d => plot(d.g.position.x, d.g.position.z, '#' + d.T.color.toString(16).padStart(6, '0'), d.type === 'heavy' ? 10 : 7));
    c.fillStyle = '#e8ecff'; c.beginPath(); c.moveTo(R, R - 12); c.lineTo(R - 8, R + 8); c.lineTo(R + 8, R + 8); c.fill();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = now / 1000;
    if (kb.hit('Escape') || kb.hit('KeyP')) { if (state === 'play') pause(); else if (state === 'paused') resume(); }
    if (state === 'play') {
      updatePlayer(dt);
      if (breakT > 0) { breakT -= dt; if (breakT <= 0) nextWave(); }
      else {
        if (waveQueue.length) { spawnT -= dt; if (spawnT <= 0 && drones.length < 22) { spawnDrone(waveQueue.shift(), spawnPoint()); spawnT = 0.7; } }
        else if (!drones.length) { const bonus = 250 * wave; score += bonus; P.hp = Math.min(100, P.hp + 15); say(`WAVE ${wave} CLEARED  +${bonus}`, 2.4); breakT = 4; sfx.pickup(); }
      }
      for (let i = pickups.length - 1; i >= 0; i--) {
        const pk = pickups[i]; pk.t -= dt; pk.m.rotation.y = t * 2; pk.m.position.y = 1.2 + Math.sin(t * 3) * 0.2;
        if (Math.hypot(pk.m.position.x - P.pos.x, pk.m.position.z - P.pos.z) < 1.6 && P.hp < 100) { P.hp = Math.min(100, P.hp + 25); sfx.pickup(); feedLine('Hull +25'); killMesh(pk.m); pickups.splice(i, 1); continue; }
        if (pk.t <= 0) { killMesh(pk.m); pickups.splice(i, 1); }
      }
    }
    if (state === 'play' || state === 'over') { updateDrones(dt, t); updateBolts(dt); }
    // fx
    for (let i = tracers.length - 1; i >= 0; i--) { const tr = tracers[i]; tr.t += dt; tr.l.material.opacity = 1 - tr.t / 0.07; if (tr.t > 0.07) { scene.remove(tr.l); tr.l.geometry.dispose(); tr.l.material.dispose(); tracers.splice(i, 1); } }
    for (let i = 0; i < SP; i++) {
      const s = sparks[i];
      if (s.life > 0) { s.life -= dt; s.v.y -= 14 * dt; s.p.addScaledVector(s.v, dt); if (s.life <= 0) s.p.y = -99; }
      spPos[i * 3] = s.p.x; spPos[i * 3 + 1] = s.p.y; spPos[i * 3 + 2] = s.p.z;
      const f = Math.max(0, Math.min(1, s.life * 3)); spCol[i * 3] = s.c.r * f; spCol[i * 3 + 1] = s.c.g * f; spCol[i * 3 + 2] = s.c.b * f;
    }
    spGeo.attributes.position.needsUpdate = true; spGeo.attributes.color.needsUpdate = true;
    for (const tr of traffic) {
      if (tr.alongX) { tr.m.position.x += tr.v * dt; if (Math.abs(tr.m.position.x) > 300) tr.m.position.x = -Math.sign(tr.v) * 300; }
      else { tr.m.position.z += tr.v * dt; if (Math.abs(tr.m.position.z) > 300) tr.m.position.z = -Math.sign(tr.v) * 300; }
    }
    for (const s of signs) s.s.material.opacity = Math.sin(t * 13 + s.ph) > 0.97 ? 0.4 : 1;
    beacons.forEach((b, i) => b.visible = Math.sin(t * 3 + i) > 0);

    // HUD
    if (state !== 'menu') {
      $h('f-wave').textContent = Math.max(1, wave); $h('f-score').textContent = score.toLocaleString();
      $h('f-left').textContent = breakT > 0 ? 'NEXT WAVE INBOUND' : `${drones.length + waveQueue.length} HOSTILE`;
      $h('f-ammo').textContent = ammo; $h('f-reload').textContent = reloadT > 0 ? 'RELOADING' : ammo <= 8 ? (isTouch ? 'LOW' : 'LOW · press R') : (isTouch ? '' : 'R to reload');
      $h('f-hp').style.transform = `scaleX(${P.hp / 100})`; $h('f-hp').style.background = P.hp < 30 ? 'var(--coral)' : 'var(--mint)';
      const g = 6 + spread * 500;
      cl[0].style.top = (-g - 9) + 'px'; cl[1].style.top = g + 'px'; cl[2].style.left = (-g - 9) + 'px'; cl[3].style.left = g + 'px';
      dmgFlash = Math.max(0, dmgFlash - dt); vign.style.opacity = Math.min(1, dmgFlash * 1.6 + (P.hp < 30 ? 0.25 : 0));
      if (hitm._t > 0) { hitm._t -= dt; if (hitm._t <= 0) hitm.style.opacity = 0; }
      if (dirInd._t > 0) { dirInd._t -= dt; if (dirInd._t <= 0) dirInd.style.opacity = 0; }
      if (centerT > 0) { centerT -= dt; if (centerT <= 0) center.textContent = ''; }
      drawRadar();
    }
    if (state === 'menu') { cam.position.set(Math.sin(t * 0.08) * 40, 24, Math.cos(t * 0.08) * 40); cam.lookAt(0, 6, 0); }
    renderer.render(scene, cam);
  }

  function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  raf = requestAnimationFrame(frame);

  ui = menu(host, {
    title: 'Gridlock: City Ops',
    body: `<p>You hold the plaza at the centre of Sector 7. Sentinel drones route in through the streets in waves. Use the barricades, keep moving, and grab green hull packs when they drop.</p>${controlsHTML()}`,
    buttons: [['Deploy', begin], ['Exit to hub', () => api.exit(), true]],
  });

  return {
    dispose() {
      cancelAnimationFrame(raf); kb.dispose();
      removeEventListener('resize', resize); removeEventListener('mousemove', onMove); removeEventListener('mouseup', onUp);
      document.removeEventListener('pointerlockchange', onLockChange);
      if (document.pointerLockElement) document.exitPointerLock();
      disposeScene(scene, renderer);
    },
  };
}

function controlsHTML() {
  return isTouch
    ? `<div class="keys"><kbd>Left thumb</kbd><span>Move</span><kbd>Right thumb</kbd><span>Look</span><kbd>FIRE / JUMP / RELOAD</kbd><span>Buttons</span></div>`
    : `<div class="keys"><kbd>Mouse</kbd><span>Look (click to capture)</span><kbd>Click</kbd><span>Fire (hold for auto)</span><kbd>W A S D</kbd><span>Move</span><kbd>Shift</kbd><span>Sprint</span><kbd>Space</kbd><span>Jump</span><kbd>R</kbd><span>Reload</span><kbd>Arrow keys</kbd><span>Look without the mouse</span><kbd>Esc</kbd><span>Pause</span></div>`;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
