// GRIDLOCK: CITY OPS — wave shooter. Two maps, two weapons, grenades, five drone types and a boss every fifth wave.
import * as THREE from 'three';
import { store, callsign } from '../store.js';
import { sfx } from '../sfx.js';
import { makeRenderer, el, menu, keyInput, touchPad, disposeScene, isTouch } from './common.js';
import { MAPS, buildMap, CELL, BOUND } from './fps-maps.js';

const EYE = 1.65, RAD = 0.45;
const TYPES = {
  scout: { hp: 50, speed: 12, r: 0.6, cd: 1.5, dmg: 6, pts: 100, color: 0x5dffb0, range: 13, bolt: 38 },
  sentinel: { hp: 100, speed: 7.5, r: 0.85, cd: 1.3, dmg: 9, pts: 150, color: 0xff4f5e, range: 18, bolt: 32 },
  darter: { hp: 35, speed: 19, r: 0.5, cd: 99, dmg: 22, pts: 140, color: 0xff4fd8, range: 0, bolt: 0, kamikaze: true },
  heavy: { hp: 320, speed: 4.2, r: 1.35, cd: 2.1, dmg: 12, pts: 400, color: 0xffd23f, range: 24, bolt: 26, spread: 3 },
  warden: { hp: 2200, speed: 3.2, r: 2.6, cd: 2.4, dmg: 10, pts: 3000, color: 0xb98cff, range: 30, bolt: 30, spread: 9, boss: true },
};
const WEAPONS = {
  arc: { name: 'Arc Rifle', mag: 30, rate: 0.095, dmg: 25, reload: 1.5, kick: 0.02 },
  rail: { name: 'Rail Lance', mag: 5, rate: 0.85, dmg: 150, reload: 2.1, kick: 0.09, pierce: true },
};
const MAX_NADES = 3, NADE_R = 9;

export function start(host, api) {
  const renderer = makeRenderer(host);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(75, 1, 0.05, 1600);
  scene.add(cam);
  const hemi = new THREE.HemisphereLight(0x7c90ff, 0x2a1440, 1.15); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xbfc8ff, 0.7); moon.position.set(60, 140, -40); scene.add(moon);

  // ---------- map ----------
  let mapId = MAPS[store.get('fpsMap')] ? store.get('fpsMap') : 'sector7';
  let map = null, boxes = [], ints = [];
  function loadMap(id) {
    if (map) { scene.remove(map.group); map.group.traverse(o => { o.geometry?.dispose(); const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []; ms.forEach(m => { m.map?.dispose(); m.dispose(); }); }); }
    mapId = id; map = buildMap(id); boxes = map.boxes; ints = map.ints;
    scene.add(map.group); scene.fog = map.fog;
    hemi.color.setHex(map.hemi[0]); hemi.groundColor.setHex(map.hemi[1]); hemi.intensity = map.hemi[2];
  }
  loadMap(mapId);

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
  function wallDist(o, dir, max) {
    let best = max;
    for (const b of boxes) { const t = rayBox(o.x, o.y, o.z, dir.x, dir.y, dir.z, b, best); if (t < best) best = t; }
    if (dir.y < 0) { const t = -o.y / dir.y; if (t < best) best = t; }
    return best;
  }
  function blocked(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
    for (const bx of boxes) if (bx.h > 0.5 && rayBox(a.x, a.y, a.z, dx / L, dy / L, dz / L, bx, L) < L) return true;
    return false;
  }
  function pushOut(p, r, feetY, top = 999) {
    let ground = 0;
    for (const b of boxes) {
      if (feetY >= b.h - 0.45 && b.h < 3) { // low cover and sidewalks can be stood on
        if (p.x > b.x0 - r * 0.5 && p.x < b.x1 + r * 0.5 && p.z > b.z0 - r * 0.5 && p.z < b.z1 + r * 0.5) ground = Math.max(ground, b.h);
        continue;
      }
      if (feetY > b.h || top < 0) continue;
      const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
        else {
          const pen = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z]; const m = Math.min(...pen);
          if (m === pen[0]) p.x = b.x0 - r; else if (m === pen[1]) p.x = b.x1 + r; else if (m === pen[2]) p.z = b.z0 - r; else p.z = b.z1 + r;
        }
      }
    }
    p.x = Math.max(-BOUND, Math.min(BOUND, p.x)); p.z = Math.max(-BOUND, Math.min(BOUND, p.z));
    return ground;
  }
  const inBox = p => boxes.some(b => p.y < b.h && p.y > 0 && p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1);

  // ---------- weapons ----------
  const rig = new THREE.Group(); cam.add(rig);
  const GUN_REST = new THREE.Vector3(0.24, -0.24, -0.5);
  rig.position.copy(GUN_REST);
  const flashLight = new THREE.PointLight(0xffc870, 0, 12); flashLight.position.set(0.24, -0.2, -1.3); cam.add(flashLight);
  function makeGun(kind) {
    const g = new THREE.Group(); rig.add(g);
    const body = new THREE.MeshStandardMaterial({ color: kind === 'rail' ? 0x23264a : 0x3a4290, metalness: 0.45, roughness: 0.4, emissive: kind === 'rail' ? 0x0a0c2a : 0x1a2268 });
    const glow = new THREE.MeshBasicMaterial({ color: kind === 'rail' ? 0x5ce1ff : 0xffd23f });
    const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
    let muzzleZ;
    if (kind === 'arc') {
      add(new THREE.BoxGeometry(0.11, 0.14, 0.55), body, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.03, 0.035, 0.42, 10), body, 0, 0.02, -0.45, Math.PI / 2);
      add(new THREE.BoxGeometry(0.09, 0.2, 0.09), body, 0, -0.14, 0.12, 0.3);
      add(new THREE.BoxGeometry(0.08, 0.16, 0.12), body, 0, -0.12, -0.12, -0.1);
      add(new THREE.BoxGeometry(0.06, 0.05, 0.16), body, 0, 0.1, -0.02);
      add(new THREE.BoxGeometry(0.115, 0.02, 0.4), glow, 0, 0.035, -0.02);
      muzzleZ = -0.7;
    } else {
      add(new THREE.BoxGeometry(0.12, 0.13, 0.5), body, 0, 0, 0.05);
      for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.025, 0.05, 0.75), body, s * 0.045, 0.02, -0.48);
      add(new THREE.BoxGeometry(0.02, 0.02, 0.72), glow, 0, 0.02, -0.48);
      for (let i = 0; i < 4; i++) { const c = add(new THREE.TorusGeometry(0.07, 0.012, 6, 16), glow, 0, 0.02, -0.25 - i * 0.14); c.userData.coil = i; }
      add(new THREE.BoxGeometry(0.09, 0.2, 0.09), body, 0, -0.14, 0.18, 0.3);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 10), body, 0, 0.12, -0.05, Math.PI / 2);
      add(new THREE.CircleGeometry(0.03, 12), glow, 0, 0.12, -0.2);
      muzzleZ = -0.9;
    }
    const ammoBar = add(new THREE.BoxGeometry(0.02, 0.02, 0.3), new THREE.MeshBasicMaterial({ color: 0x5dffb0 }), 0.065, -0.02, -0.02);
    const muzzle = add(new THREE.PlaneGeometry(0.35, 0.35), new THREE.MeshBasicMaterial({ color: kind === 'rail' ? 0x9fe9ff : 0xffd28a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 0.02, muzzleZ);
    g.traverse(o => { if (o.material) o.renderOrder = 10; });
    return { g, muzzle, ammoBar, glow, coils: g.children.filter(c => c.userData.coil != null) };
  }
  const guns = { arc: makeGun('arc'), rail: makeGun('rail') };
  const W = { cur: 'arc', next: null, swapT: 0, ammo: { arc: 30, rail: 5 }, reloadT: 0, fireT: 0 };

  // tracers, beams, sparks, explosions
  const fxs = [];
  const tracerMat = new THREE.LineBasicMaterial({ color: 0xffe6a0, transparent: true });
  function tracer(a, b) {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), tracerMat.clone()); scene.add(l);
    fxs.push({ t: 0, life: 0.07, o: l, tick: k => { l.material.opacity = 1 - k; } });
  }
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); beamGeo.translate(0, 0.5, 0);
  const UP = new THREE.Vector3(0, 1, 0);
  function beam(a, b) {
    const dir = b.clone().sub(a), L = dir.length(); dir.normalize();
    const g = new THREE.Group(); g.position.copy(a); g.quaternion.setFromUnitVectors(UP, dir);
    const core = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const halo = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0x5ce1ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    core.scale.set(0.035, L, 0.035); halo.scale.set(0.16, L, 0.16); g.add(core, halo); scene.add(g);
    fxs.push({ t: 0, life: 0.35, o: g, tick: k => { core.material.opacity = 1 - k; halo.material.opacity = 0.5 * (1 - k); halo.scale.x = halo.scale.z = 0.16 + k * 0.4; } });
  }
  const shockGeo = new THREE.SphereGeometry(1, 20, 14);
  const boomLight = new THREE.PointLight(0xffa040, 0, 40); scene.add(boomLight);
  let shake = 0;
  function explosion(pos, radius, color = 0xffa040) {
    burst(pos, color, 50, radius * 1.6); burst(pos, 0xffffff, 20, radius); burst(pos, 0x555566, 20, radius * 0.6);
    const m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.position.copy(pos); scene.add(m);
    fxs.push({ t: 0, life: 0.45, o: m, tick: k => { m.scale.setScalar(0.5 + k * radius); m.material.opacity = (1 - k) * 0.8; } });
    boomLight.position.copy(pos); boomLight.color.setHex(color); boomLight.intensity = 60;
    const d = pos.distanceTo(P.pos); shake = Math.max(shake, Math.max(0, 1 - d / 40) * 0.6);
    sfx.boom(Math.max(0.25, 1 - d / 60));
  }
  const SP = 700, spPos = new Float32Array(SP * 3), spCol = new Float32Array(SP * 3), sparks = [];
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
  const drones = [], bolts = [], pickups = [], nades = [];
  const boltGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const droneBody = new THREE.MeshStandardMaterial({ color: 0x14172a, metalness: 0.8, roughness: 0.3 });
  function droneModel(type, T) {
    const g = new THREE.Group(), r = T.r;
    const ringMat = new THREE.MeshBasicMaterial({ color: T.color });
    const spin = [];
    if (type === 'darter') {
      const b = new THREE.Mesh(new THREE.ConeGeometry(r * 0.8, r * 2.6, 8), droneBody); b.rotation.x = Math.PI / 2; g.add(b);
      for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(r * 0.08, r * 1.2, r * 0.8), ringMat); f.position.z = -r * 0.7; f.rotation.z = i * Math.PI * 2 / 3; f.position.x = Math.sin(f.rotation.z) * r * 0.5; f.position.y = Math.cos(f.rotation.z) * r * 0.5; g.add(f); }
      const tail = new THREE.Mesh(new THREE.SphereGeometry(r * 0.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); tail.position.z = -r * 1.3; g.add(tail);
    } else {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), droneBody));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.45, r * 0.09, 6, 28), ringMat); ring.rotation.x = Math.PI / 2; g.add(ring); spin.push(['z', ring, 3]);
      for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(r * 0.12, r * 0.9, r * 0.7), droneBody); f.position.x = s * r * 1.1; g.add(f); }
      if (type === 'warden') {
        const r2 = new THREE.Mesh(new THREE.TorusGeometry(r * 1.75, r * 0.06, 6, 40), ringMat); g.add(r2); spin.push(['y', r2, -1.2]);
        const pivot = new THREE.Group(); g.add(pivot); spin.push(['y', pivot, 0.8]);
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, p = new THREE.Mesh(new THREE.BoxGeometry(r * 0.7, r * 1.1, r * 0.15), droneBody); p.position.set(Math.sin(a) * r * 1.25, 0, Math.cos(a) * r * 1.25); p.rotation.y = a; pivot.add(p); const s = new THREE.Mesh(new THREE.BoxGeometry(r * 0.5, r * 0.05, r * 0.17), ringMat); s.position.copy(p.position); s.rotation.y = a; pivot.add(s); }
        const crown = new THREE.Mesh(new THREE.ConeGeometry(r * 0.5, r * 0.9, 6), droneBody); crown.position.y = r * 1.1; g.add(crown);
      }
      if (type === 'heavy') { for (const s of [-1, 1]) { const pod = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.22, r * 0.9, 8), droneBody); pod.rotation.x = Math.PI / 2; pod.position.set(s * r * 0.75, -r * 0.6, r * 0.3); g.add(pod); } }
    }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.32, 10, 8), ringMat); eye.position.z = r * 0.85; g.add(eye);
    return { g, ringMat, eye, spin };
  }
  function spawnDrone(type, pos) {
    const T = TYPES[type];
    const m = droneModel(type, T);
    m.g.position.copy(pos); scene.add(m.g);
    const hp = type === 'warden' ? T.hp + 500 * (Math.floor(wave / 5) - 1) : Math.round(T.hp * (1 + (wave - 1) * 0.05));
    const d = { type, T, ...m, hp, maxHp: hp, cd: T.cd * (0.6 + Math.random()), strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 2, wp: null, hover: T.boss ? 9 : 2.6 + Math.random() * 2.4, ph: Math.random() * 6, flash: 0, losT: 0, los: false, summonT: 6 };
    drones.push(d);
    if (T.boss) { boss = d; bossBar.style.display = 'block'; say('WARDEN INBOUND', 2.6); [0, 260, 520].forEach(ms => setTimeout(() => sfx.beep(220, 0.2, 'sawtooth', 0.2), ms)); }
  }

  // ---------- player ----------
  const P = { pos: new THREE.Vector3(0, 0, 8), vel: new THREE.Vector3(), vy: 0, yaw: Math.PI, pitch: 0, hp: 100, grounded: true };
  let recoil = 0, spread = 0, bob = 0, boss = null, nadeCount = MAX_NADES;
  let score = 0, kills = 0, shots = 0, hits = 0, crits = 0, wave = 0, waveQueue = [], spawnT = 0, breakT = 0, dmgFlash = 0;
  let combo = 0, comboT = 0, bestCombo = 0;

  // ---------- HUD ----------
  const hud = el('div', 'ghud', null, host);
  const vign = el('div', '', null, hud); vign.style.cssText = 'position:absolute;inset:0;box-shadow:inset 0 0 160px 40px rgba(255,79,94,.85);opacity:0;transition:opacity .1s';
  const cross = el('div', '', `<i></i><i></i><i></i><i></i>`, hud);
  cross.style.cssText = 'position:absolute;left:50%;top:50%;width:0;height:0';
  const cl = [...cross.querySelectorAll('i')];
  cl.forEach((i, n) => { i.style.cssText = `position:absolute;background:#e8ecff;box-shadow:0 0 2px #000;${n < 2 ? 'width:2px;height:9px;left:-1px' : 'height:2px;width:9px;top:-1px'}`; });
  const hitm = el('div', '', '', hud); hitm.style.cssText = 'position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-11px;opacity:0;background:linear-gradient(45deg,transparent 45%,#fff 45% 55%,transparent 55%),linear-gradient(-45deg,transparent 45%,#fff 45% 55%,transparent 55%);-webkit-mask:radial-gradient(circle,transparent 5px,#000 6px);mask:radial-gradient(circle,transparent 5px,#000 6px)';
  const dirInd = el('div', '', '', hud); dirInd.style.cssText = 'position:absolute;left:50%;top:50%;width:220px;height:220px;margin:-110px;border-radius:50%;border:4px solid transparent;border-top-color:#ff4f5e;opacity:0;transition:opacity .3s';
  el('div', 'tl', `<div class="label" id="f-map"></div><div class="label" style="margin-top:6px">WAVE</div><div class="big num" id="f-wave">1</div><div class="label" style="margin-top:8px">SCORE</div><div class="num" id="f-score" style="font-size:1.4rem">0</div><div class="label" id="f-left" style="margin-top:6px"></div><div class="num" id="f-combo" style="margin-top:6px;color:var(--signal);font-size:1.1rem"></div>`, hud);
  const tr = el('div', 'tr', '', hud);
  const radar = el('canvas', '', null, tr); radar.width = 280; radar.height = 280; radar.style.cssText = `width:${isTouch ? 100 : 140}px;height:${isTouch ? 100 : 140}px;display:block;margin-left:auto`;
  const feed = el('div', '', '', tr); feed.style.cssText = 'margin-top:8px;font-size:.72rem;line-height:1.7;color:var(--mute);text-align:right';
  el('div', 'bl', `<div class="label">HULL</div><div style="width:${isTouch ? 140 : 220}px;height:10px;border:1px solid var(--line);margin-top:6px;${isTouch ? 'margin-bottom:96px' : ''}"><i id="f-hp" style="display:block;height:100%;background:var(--mint);transform-origin:0;transition:transform .15s"></i></div>`, hud);
  el('div', 'br', `<div class="label" id="f-wname"></div><div class="big num"><span id="f-ammo">30</span><small id="f-mag" style="font-size:.4em;color:var(--mute)"> / 30</small></div><div class="label" id="f-nades" style="margin-top:6px"></div><div class="label" id="f-reload" style="margin-top:4px"></div>`, hud).style.marginBottom = isTouch ? '96px' : '';
  const bossBar = el('div', '', `<div class="label" style="text-align:center;margin-bottom:6px">WARDEN</div><div style="height:8px;border:1px solid var(--line)"><i id="f-boss" style="display:block;height:100%;background:#b98cff;transform-origin:0"></i></div>`, hud);
  bossBar.style.cssText = 'position:absolute;top:64px;left:50%;transform:translateX(-50%);width:min(420px,50vw);display:none';
  const center = el('div', 'center', '', hud); center.style.fontSize = 'clamp(1.6rem,5vw,3.4rem)';
  const $h = id => hud.querySelector('#' + id);
  const exitBtn = el('button', 'gx', isTouch ? 'Pause' : 'Esc · Pause', host); exitBtn.type = 'button';
  exitBtn.addEventListener('click', () => pause());
  let centerT = 0;
  const say = (t, s = 1.6) => { center.textContent = t; centerT = s; };
  function feedLine(t, color) { const d = document.createElement('div'); d.textContent = t; if (color) d.style.color = color; feed.prepend(d); while (feed.children.length > 5) feed.lastChild.remove(); setTimeout(() => d.remove(), 4000); }

  // ---------- input ----------
  const kb = keyInput();
  const canvas = renderer.domElement;
  let locked = false, lockFailed = false, mouseDown = false;
  const tp = touchPad(host, [{ id: 'swap', label: 'SWAP', side: 'l' }, { id: 'nade', label: 'NADE', side: 'l' }, { id: 'jump', label: 'JUMP', side: 'r' }, { id: 'reload', label: 'RELOAD', side: 'r' }, { id: 'fire', label: 'FIRE', side: 'r' }]);
  const tpPrev = {};
  const tpHit = id => { const h = tp[id] && !tpPrev[id]; tpPrev[id] = tp[id]; return h; };
  function lock() {
    if (isTouch || lockFailed) return;
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { lockFailed = true; }); } catch { lockFailed = true; }
  }
  const onLockChange = () => {
    const was = locked; locked = document.pointerLockElement === canvas;
    if (was && !locked && state === 'play') pause();
  };
  const onLockErr = () => { lockFailed = true; };
  document.addEventListener('pointerlockchange', onLockChange);
  document.addEventListener('pointerlockerror', onLockErr);
  const onMove = e => {
    if (state !== 'play' || isTouch || (!locked && !lockFailed)) return;
    P.yaw -= e.movementX * 0.0022; P.pitch -= e.movementY * 0.0022;
    P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch));
  };
  addEventListener('mousemove', onMove);
  canvas.addEventListener('mousedown', e => { if (state !== 'play') return; if (!locked) lock(); if (e.button === 0) mouseDown = true; if (e.button === 2) throwNade(); });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  const onUp = e => { if (e.button === 0) mouseDown = false; };
  addEventListener('mouseup', onUp);
  let wheelAt = 0;
  const onWheel = e => { if (state !== 'play' || Math.abs(e.deltaY) < 4 || W.swapT > 0 || e.timeStamp - wheelAt < 400) return; wheelAt = e.timeStamp; swapTo(W.cur === 'arc' ? 'rail' : 'arc'); };
  canvas.addEventListener('wheel', onWheel, { passive: true });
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
  function clearWorld() {
    drones.splice(0).forEach(d => killMesh(d.g));
    bolts.splice(0).forEach(b => killMesh(b.m));
    pickups.splice(0).forEach(p => killMesh(p.m));
    nades.splice(0).forEach(n => killMesh(n.m));
    boss = null; bossBar.style.display = 'none';
  }
  function begin() {
    ui?.close(); ui = null; kb.flush();
    clearWorld();
    Object.assign(P, { vy: 0, yaw: Math.PI, pitch: 0, hp: 100 }); P.pos.set(0, 0, 8); P.vel.set(0, 0, 0);
    Object.assign(W, { cur: 'arc', next: null, swapT: 0, reloadT: 0, fireT: 0 }); W.ammo.arc = 30; W.ammo.rail = 5;
    nadeCount = MAX_NADES; score = 0; kills = 0; shots = 0; hits = 0; crits = 0; wave = 0; waveQueue = []; breakT = 1.2; combo = 0; comboT = 0; bestCombo = 0;
    state = 'play'; last = performance.now(); lock();
    $h('f-map').textContent = MAPS[mapId].name.toUpperCase();
    say('HOLD THE PLAZA', 2);
  }
  function pause() {
    if (state !== 'play') return;
    state = 'paused'; mouseDown = false;
    if (document.pointerLockElement) document.exitPointerLock();
    ui = menu(host, { title: 'Paused', body: controlsHTML(), buttons: [['Resume', resume], ['Restart', begin, true], ['Change map', () => { ui?.close(); clearWorld(); setup(); }, true], ['Exit to hub', () => api.exit(), true]] });
  }
  function resume() { ui?.close(); ui = null; state = 'play'; last = performance.now(); kb.flush(); lock(); }
  function gameOver() {
    state = 'over'; mouseDown = false;
    if (document.pointerLockElement) document.exitPointerLock();
    const key = 'fpsBest_' + mapId, mapBest = store.get(key, 0), isBest = score > mapBest;
    if (isBest) store.set(key, score);
    if (score > store.get('fpsBest', 0)) store.set('fpsBest', score);
    store.set('fpsGames', store.get('fpsGames', 0) + 1);
    const acc = shots ? Math.round(hits / shots * 100) : 0;
    ui = menu(host, {
      title: 'Hull breached',
      body: `<table><tr><td>Map</td><td>${MAPS[mapId].name}</td></tr><tr><td>Score</td><td>${score.toLocaleString()}${isBest ? ' · new map best' : ` · best ${mapBest.toLocaleString()}`}</td></tr><tr><td>Wave reached</td><td>${wave}</td></tr><tr><td>Drones down</td><td>${kills}</td></tr><tr><td>Accuracy</td><td>${acc}%</td></tr><tr><td>Eye crits</td><td>${crits}</td></tr><tr><td>Best combo</td><td>x${bestCombo}</td></tr></table><p>${esc(callsign())}, your best is posted to the season board.</p>`,
      buttons: [['Deploy again', begin], ['Change map', () => { ui?.close(); clearWorld(); setup(); }, true], ['Exit to hub', () => api.exit(), true]],
    });
  }
  function setup() {
    state = 'menu';
    const opts = Object.entries(MAPS).map(([id, m]) => `<button type="button" class="opt" data-map="${id}" aria-pressed="${id === mapId}"><b>${m.name}</b><span>${m.blurb}</span><em>Best ${store.get('fpsBest_' + id, 0).toLocaleString()}</em></button>`).join('');
    ui = menu(host, {
      title: 'Gridlock: City Ops',
      body: `<p>Hold the plaza. Drones route in through the streets in waves; every fifth wave a Warden arrives. Shoot the glowing eye for double damage, chain kills for a combo multiplier.</p><div class="opts">${opts}</div>${controlsHTML()}`,
      buttons: [['Deploy', begin], ['Exit to hub', () => api.exit(), true]],
    });
    ui.root.querySelectorAll('.opt').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation();
      ui.root.querySelectorAll('.opt').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
      if (b.dataset.map !== mapId) { loadMap(b.dataset.map); store.set('fpsMap', mapId); }
      sfx.beep(520, 0.05, 'square', 0.1);
    }));
  }
  function killMesh(m) { scene.remove(m); m.traverse(o => { if (o.geometry && o.geometry !== boltGeo && o.geometry !== shockGeo && o.geometry !== beamGeo) o.geometry.dispose(); }); }

  function nextWave() {
    wave++;
    const bossWave = wave % 5 === 0;
    const n = bossWave ? 2 + wave : 3 + wave * 2;
    waveQueue = [];
    for (let i = 0; i < n; i++) {
      const r = i % 7;
      waveQueue.push(wave >= 4 && r === 6 ? 'heavy' : wave >= 3 && (r === 2 || r === 5) ? 'darter' : wave >= 2 && (r === 1 || r === 4) ? 'scout' : 'sentinel');
    }
    if (bossWave) waveQueue.splice(2, 0, 'warden');
    else if (wave >= 6) waveQueue.push('heavy');
    spawnT = 0.5;
    say(bossWave ? `WAVE ${wave} · BOSS` : `WAVE ${wave}`, 1.8); sfx.beep(440, 0.25, 'triangle'); setTimeout(() => sfx.beep(660, 0.3, 'triangle'), 180);
  }
  function spawnPoint() {
    const far = ints.filter(p => Math.hypot(p.x - P.pos.x, p.y - P.pos.z) > 75);
    const p = far[Math.floor(Math.random() * far.length)] || ints[0];
    return new THREE.Vector3(p.x, 4, p.y);
  }

  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), eyeV = new THREE.Vector3();
  function droneHits(o, dir, maxT) {
    const out = [];
    for (const d of drones) {
      const c = d.g.position; tmp.subVectors(o, c);
      const R = d.T.r * (d.T.boss ? 1.6 : 1.25);
      const bq = tmp.dot(dir), cq = tmp.lengthSq() - R * R, disc = bq * bq - cq;
      if (disc < 0) continue;
      const t = -bq - Math.sqrt(disc);
      if (t > 0 && t < maxT) out.push({ d, t });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  function damage(d, amount, hitPoint) {
    let crit = false;
    if (hitPoint) { d.eye.getWorldPosition(tmp2); crit = hitPoint.distanceTo(tmp2) < d.T.r * 0.6; }
    if (crit) { amount *= 2; crits++; }
    d.hp -= amount; d.flash = 0.08;
    hitm.style.opacity = 1; hitm._t = 0.12; hitm.style.filter = crit ? 'drop-shadow(0 0 3px #ff4f5e) sepia(1) saturate(9) hue-rotate(-40deg)' : '';
    crit ? sfx.beep(1400, 0.05, 'square', 0.12) : sfx.hit();
    if (hitPoint) burst(hitPoint, crit ? 0xffffff : d.T.color, crit ? 14 : 8, 5);
    if (d.hp <= 0 && drones.includes(d)) destroy(d, crit);
  }
  function shoot() {
    const wpn = WEAPONS[W.cur], gun = guns[W.cur];
    W.fireT = wpn.rate; W.ammo[W.cur]--; shots++;
    recoil += wpn.kick;
    gun.muzzle.material.opacity = 1; gun.muzzle.rotation.z = Math.random() * 3; flashLight.intensity = W.cur === 'rail' ? 14 : 6;
    flashLight.color.setHex(W.cur === 'rail' ? 0x9fe9ff : 0xffc870);
    rig.position.z = GUN_REST.z + (W.cur === 'rail' ? 0.16 : 0.06);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    if (W.cur === 'arc') { const s = spread + 0.004; dir.x += (Math.random() - 0.5) * s * 2; dir.y += (Math.random() - 0.5) * s * 2; dir.z += (Math.random() - 0.5) * s * 2; dir.normalize(); }
    const o = cam.position;
    const wall = wallDist(o, dir, 300);
    const hitsAlong = droneHits(o, dir, wall);
    const mz = new THREE.Vector3(); gun.muzzle.getWorldPosition(mz);
    if (W.cur === 'rail') {
      sfx.beep(90, 0.35, 'sawtooth', 0.25); sfx.beep(1800, 0.12, 'sine', 0.15); sfx.whoosh?.();
      const end = o.clone().addScaledVector(dir, wall);
      beam(mz, end);
      if (wall < 300) burst(end, 0x9fe9ff, 16, 7);
      if (hitsAlong.length) hits++;
      for (const h of hitsAlong) damage(h.d, wpn.dmg, o.clone().addScaledVector(dir, h.t));
      if (hitsAlong.length >= 2) feedLine(`PIERCE x${hitsAlong.length}`, '#5ce1ff');
    } else {
      sfx.shot();
      const h = hitsAlong[0], end = o.clone().addScaledVector(dir, h ? h.t : wall);
      tracer(mz, end);
      if (h) { hits++; damage(h.d, wpn.dmg, end); } else if (wall < 300) burst(end, 0xffd9a0, 6, 4);
    }
  }
  function destroy(d, crit) {
    drones.splice(drones.indexOf(d), 1);
    if (d.T.boss) { explosion(d.g.position, 14, 0xb98cff); explosion(d.g.position.clone().add(new THREE.Vector3(2, 1, 0)), 9, 0xffd23f); boss = null; bossBar.style.display = 'none'; say('WARDEN DOWN', 2.4); }
    else { burst(d.g.position, d.T.color, 40, 12); burst(d.g.position, 0xffffff, 16, 8); sfx.boom(0.5); }
    kills++;
    combo = comboT > 0 ? combo + 1 : 1; comboT = 3; bestCombo = Math.max(bestCombo, combo);
    const mult = Math.min(5, combo);
    const pts = (d.T.pts + wave * 10) * mult;
    score += pts;
    feedLine(`${d.type.toUpperCase()} down${crit ? ' · CRIT' : ''}  +${pts}${mult > 1 ? ` (x${mult})` : ''}`, crit ? '#ff4f5e' : null);
    if (d.T.boss) { drop('hp', d.g.position); drop('nade', d.g.position.clone().add(new THREE.Vector3(2, 0, 1))); drop('nade', d.g.position.clone().add(new THREE.Vector3(-2, 0, -1))); }
    else if (Math.random() < 0.16 || d.type === 'heavy') drop('hp', d.g.position);
    else if (Math.random() < 0.1) drop('nade', d.g.position);
    killMesh(d.g);
  }
  const hpMat = new THREE.MeshBasicMaterial({ color: 0x5dffb0 }), ndMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  function drop(kind, pos) {
    const g = new THREE.Group();
    if (kind === 'hp') g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.28), hpMat), new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.9, 0.28), hpMat));
    else { g.add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), ndMat)); const r = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 6, 20), ndMat); g.add(r); }
    g.position.set(Math.max(-BOUND + 2, Math.min(BOUND - 2, pos.x)), 1.2, Math.max(-BOUND + 2, Math.min(BOUND - 2, pos.z)));
    scene.add(g); pickups.push({ m: g, t: 22, kind });
  }
  function hurt(dmg, from) {
    if (state !== 'play') return;
    P.hp -= dmg; dmgFlash = 0.5; sfx.hurt(); shake = Math.max(shake, 0.15);
    const a = Math.atan2(from.x - P.pos.x, from.z - P.pos.z);
    dirInd.style.transform = `rotate(${(P.yaw - a + Math.PI) * 180 / Math.PI}deg)`; dirInd.style.opacity = 1; dirInd._t = 0.8;
    if (P.hp <= 0) { P.hp = 0; gameOver(); }
  }

  // ---------- grenades ----------
  const nadeGeo = new THREE.SphereGeometry(0.18, 10, 8);
  function throwNade() {
    if (state !== 'play' || nadeCount <= 0 || W.swapT > 0) return;
    nadeCount--;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const m = new THREE.Group();
    m.add(new THREE.Mesh(nadeGeo, droneBody));
    const led = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 6, 16), new THREE.MeshBasicMaterial({ color: 0xffd23f })); m.add(led);
    m.position.copy(cam.position).addScaledVector(dir, 0.6); m.position.y -= 0.2;
    scene.add(m);
    nades.push({ m, led, v: dir.multiplyScalar(19).add(new THREE.Vector3(P.vel.x, 4.5 + P.vy * 0.5, P.vel.z)), fuse: 1.5 });
    sfx.whoosh?.(); sfx.beep(700, 0.04, 'square', 0.1);
  }
  function updateNades(dt) {
    for (let i = nades.length - 1; i >= 0; i--) {
      const n = nades[i], p = n.m.position;
      n.fuse -= dt; n.v.y -= 22 * dt;
      const prev = p.clone();
      p.addScaledVector(n.v, dt);
      if (inBox(p)) {
        p.copy(prev);
        if (inBox(tmp.set(prev.x + n.v.x * dt, prev.y, prev.z))) n.v.x *= -0.45;
        if (inBox(tmp.set(prev.x, prev.y, prev.z + n.v.z * dt))) n.v.z *= -0.45;
        if (inBox(tmp.set(prev.x, prev.y + n.v.y * dt, prev.z))) { n.v.y *= -0.35; n.v.x *= 0.7; n.v.z *= 0.7; }
        sfx.thud?.();
      }
      if (p.y < 0.18) { p.y = 0.18; if (n.v.y < -2) sfx.beep(240, 0.03, 'square', 0.05); n.v.y = Math.abs(n.v.y) * 0.35; n.v.x *= 0.7; n.v.z *= 0.7; }
      n.m.rotation.x += dt * 8;
      n.led.material.color.setHex(Math.sin(n.fuse * (n.fuse < 0.5 ? 60 : 20)) > 0 ? 0xffd23f : 0xff4f5e);
      if (n.fuse <= 0) {
        nades.splice(i, 1); killMesh(n.m);
        blast(p.clone(), NADE_R, 190, 0xffa040, 0.35);
      }
    }
  }
  function blast(pos, R, dmg, color, selfMul) {
    explosion(pos, R, color);
    for (const d of dmg > 0 ? [...drones] : []) {
      const dist = d.g.position.distanceTo(pos);
      if (dist < R + d.T.r && !blocked(pos.clone().setY(pos.y + 0.3), d.g.position)) damage(d, dmg * Math.max(0.25, 1 - dist / (R + d.T.r)), null);
    }
    eyeV.set(P.pos.x, P.pos.y + 1, P.pos.z);
    const pd = eyeV.distanceTo(pos);
    if (dmg * selfMul > 0 && pd < R && !blocked(pos.clone().setY(pos.y + 0.3), eyeV)) hurt(Math.round(dmg * selfMul * (1 - pd / R)), pos);
  }

  // ---------- weapon state ----------
  function swapTo(k) {
    if (W.cur === k && !W.next) return;
    if (W.next === k) return;
    W.next = k; W.swapT = 0.4; W.reloadT = 0; sfx.beep(380, 0.05, 'square', 0.1);
  }
  function startReload() {
    const wpn = WEAPONS[W.cur];
    if (W.reloadT > 0 || W.ammo[W.cur] >= wpn.mag || W.swapT > 0) return;
    W.reloadT = wpn.reload; sfx.beep(300, 0.08, 'square', 0.15); setTimeout(() => sfx.beep(500, 0.08, 'square', 0.15), wpn.reload * 700);
  }

  function updatePlayer(dt, t) {
    const lk = 2.2 * dt;
    if (kb.has('ArrowLeft')) P.yaw += lk; if (kb.has('ArrowRight')) P.yaw -= lk;
    if (kb.has('ArrowUp')) P.pitch = Math.min(1.4, P.pitch + lk * 0.7); if (kb.has('ArrowDown')) P.pitch = Math.max(-1.4, P.pitch - lk * 0.7);
    let f = (kb.has('KeyW') ? 1 : 0) - (kb.has('KeyS') ? 1 : 0) - stick.dy;
    let s = (kb.has('KeyD') ? 1 : 0) - (kb.has('KeyA') ? 1 : 0) + stick.dx;
    const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
    const sprint = kb.has('ShiftLeft', 'ShiftRight') && f > 0;
    const sp = (sprint ? 12 : 7.5) * (W.cur === 'rail' ? 0.92 : 1);
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
    const wx = (fx * f + rx * s) * sp, wz = (fz * f + rz * s) * sp;
    const k = 1 - Math.exp(-dt * (P.grounded ? 14 : 3));
    P.vel.x += (wx - P.vel.x) * k; P.vel.z += (wz - P.vel.z) * k;
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
    if ((kb.hit('Space') || tpHit('jump')) && P.grounded) { P.vy = 7.8; P.grounded = false; }
    P.vy -= 22 * dt; P.pos.y += P.vy * dt;
    const g = pushOut(P.pos, RAD, P.pos.y, P.pos.y + 1.8);
    if (P.pos.y <= g) { if (P.vy < -9) { sfx.thud?.(); shake = Math.max(shake, 0.08); } P.pos.y = g; P.vy = 0; P.grounded = true; } else P.grounded = P.pos.y - g < 0.05;
    const moving = Math.hypot(P.vel.x, P.vel.z);
    bob += dt * moving * (sprint ? 1.1 : 1.4);

    // weapon
    if (kb.hit('Digit1')) swapTo('arc');
    if (kb.hit('Digit2')) swapTo('rail');
    if (kb.hit('KeyQ') || tpHit('swap')) swapTo((W.next || W.cur) === 'arc' ? 'rail' : 'arc');
    if (kb.hit('KeyG') || tpHit('nade')) throwNade();
    W.fireT -= dt; recoil *= Math.exp(-dt * 10);
    spread += ((moving > 1 ? 0.014 : 0.002) + (P.grounded ? 0 : 0.02) + recoil * 0.4 - spread) * Math.min(1, dt * 10);
    if (W.swapT > 0) {
      W.swapT -= dt;
      if (W.swapT <= 0.2 && W.next) { W.cur = W.next; W.next = null; W.fireT = Math.max(W.fireT, 0.15); }
    }
    const wpn = WEAPONS[W.cur];
    if ((kb.hit('KeyR') || tpHit('reload'))) startReload();
    if (W.reloadT > 0) { W.reloadT -= dt; if (W.reloadT <= 0) W.ammo[W.cur] = wpn.mag; }
    if ((mouseDown || tp.fire || kb.has('KeyF')) && W.fireT <= 0 && W.reloadT <= 0 && W.swapT <= 0) { if (W.ammo[W.cur] > 0) shoot(); else startReload(); }

    // camera
    shake *= Math.exp(-dt * 6);
    cam.position.set(P.pos.x + (Math.random() - 0.5) * shake, P.pos.y + EYE + Math.sin(bob * 2) * 0.04 * Math.min(1, moving / 6) + (Math.random() - 0.5) * shake, P.pos.z);
    cam.rotation.set(P.pitch + recoil, P.yaw, 0, 'YXZ');
    guns.arc.g.visible = W.cur === 'arc'; guns.rail.g.visible = W.cur === 'rail';
    const swapDip = W.swapT > 0 ? Math.sin((1 - W.swapT / 0.4) * Math.PI) : 0;
    const reloadDip = W.reloadT > 0 ? Math.sin(Math.min(1, (wpn.reload - W.reloadT) / wpn.reload) * Math.PI) : 0;
    const m6 = Math.min(1, moving / 6);
    rig.position.x += (GUN_REST.x + Math.cos(bob) * 0.012 * m6 - rig.position.x) * Math.min(1, dt * 14);
    rig.position.y += (GUN_REST.y + Math.abs(Math.sin(bob)) * 0.012 * m6 - reloadDip * 0.18 - swapDip * 0.35 - rig.position.y) * Math.min(1, dt * 14);
    rig.position.z += (GUN_REST.z - rig.position.z) * Math.min(1, dt * 16);
    rig.rotation.x = reloadDip * 0.7 - swapDip * 0.6; rig.rotation.z = reloadDip * 0.3;
    const gun = guns[W.cur];
    gun.muzzle.material.opacity *= Math.exp(-dt * 30); flashLight.intensity *= Math.exp(-dt * 30);
    const frac = W.ammo[W.cur] / wpn.mag;
    gun.ammoBar.scale.z = Math.max(0.01, frac); gun.ammoBar.position.z = -0.02 + (1 - frac) * 0.15;
    gun.ammoBar.material.color.setHex(frac <= 0.27 ? 0xff4f5e : 0x5dffb0);
    if (W.cur === 'rail') { const ready = W.fireT <= 0 && W.reloadT <= 0; gun.coils.forEach((c, i) => { c.scale.setScalar(ready ? 1 + Math.sin(t * 8 - i) * 0.08 : 0.7 + 0.3 * Math.min(1, 1 - W.fireT / wpn.rate)); }); gun.glow.color.setHex(ready ? 0x5ce1ff : 0x2a5a80); }
  }

  const groundIdx = v => Math.round((v - 30) / CELL) * CELL + 30;
  function updateDrones(dt, t) {
    eyeV.set(P.pos.x, P.pos.y + 1.3, P.pos.z);
    for (const d of [...drones]) {
      if (!drones.includes(d)) continue;
      const p = d.g.position, T = d.T;
      d.losT -= dt;
      if (d.losT <= 0) { d.losT = 0.25 + Math.random() * 0.15; d.los = !blocked(p, eyeV); }
      const dx = P.pos.x - p.x, dz = P.pos.z - p.z, dist = Math.hypot(dx, dz) || 1;
      let mx = 0, mz = 0, speed = T.speed;
      if (d.los && T.kamikaze) {
        d.wp = null;
        mx = dx / dist; mz = dz / dist;
        speed *= 1 + Math.min(1, 20 / dist) * 0.3;
        if (Math.hypot(dist, p.y - eyeV.y) < 2 && state === 'play') {
          drones.splice(drones.indexOf(d), 1); killMesh(d.g);
          blast(p.clone(), 5, 0, T.color, 0); hurt(T.dmg, p); feedLine('DARTER impact', '#ff4fd8');
          continue;
        }
      } else if (d.los) {
        d.wp = null;
        const want = T.range;
        const radial = dist > want + 3 ? 1 : dist < want - 4 ? -0.8 : 0;
        d.strafeT -= dt; if (d.strafeT <= 0) { d.strafe *= -1; d.strafeT = 1.5 + Math.random() * 2; }
        mx = dx / dist * radial + (-dz / dist) * d.strafe * 0.7;
        mz = dz / dist * radial + (dx / dist) * d.strafe * 0.7;
        d.cd -= dt;
        if (d.cd <= 0 && dist < (T.boss ? 70 : 55) && state === 'play') { d.cd = T.cd * (0.75 + Math.random() * 0.5); fire(d, dist); }
      } else {
        if (!d.wp || Math.hypot(d.wp.x - p.x, d.wp.y - p.z) < 3) {
          const gx = groundIdx(p.x), gz = groundIdx(p.z);
          const onX = Math.abs(p.z - gz) < 8, onZ = Math.abs(p.x - gx) < 8;
          const tx = groundIdx(P.pos.x), tz = groundIdx(P.pos.z);
          if (onX && onZ) {
            const ex = tx - gx, ez = tz - gz;
            if (Math.abs(ex) >= Math.abs(ez) && ex !== 0) d.wp = new THREE.Vector2(gx + Math.sign(ex) * CELL, gz);
            else if (ez !== 0) d.wp = new THREE.Vector2(gx, gz + Math.sign(ez) * CELL);
            else d.wp = new THREE.Vector2(P.pos.x, P.pos.z);
          } else if (onX) d.wp = new THREE.Vector2(Math.abs(P.pos.x - p.x) < CELL && Math.abs(P.pos.z - p.z) < 10 ? P.pos.x : groundIdx(p.x + Math.sign(dx) * 29), gz);
          else if (onZ) d.wp = new THREE.Vector2(gx, Math.abs(P.pos.z - p.z) < CELL && Math.abs(P.pos.x - p.x) < 10 ? P.pos.z : groundIdx(p.z + Math.sign(dz) * 29));
          else d.wp = new THREE.Vector2(P.pos.x, P.pos.z);
          d.wp.x = Math.max(-BOUND + 4, Math.min(BOUND - 4, d.wp.x)); d.wp.y = Math.max(-BOUND + 4, Math.min(BOUND - 4, d.wp.y));
        }
        const wx = d.wp.x - p.x, wz = d.wp.y - p.z, wl = Math.hypot(wx, wz) || 1;
        mx = wx / wl; mz = wz / wl;
      }
      // the Warden calls in darters
      if (T.boss && state === 'play') {
        d.summonT -= dt;
        if (d.summonT <= 0 && drones.length < 22) { d.summonT = 9; for (const s of [-1, 1]) spawnDrone('darter', p.clone().add(new THREE.Vector3(s * 3.5, -2, 0))); burst(p, T.color, 30, 10); sfx.beep(160, 0.3, 'sawtooth', 0.2); }
      }
      for (const o of drones) {
        if (o === d) continue;
        const ox = p.x - o.g.position.x, oz = p.z - o.g.position.z, od = Math.hypot(ox, oz), min = (T.r + o.T.r) * 1.6 + 1;
        if (od < min && od > 0) { mx += ox / od * (min - od) * 0.3; mz += oz / od * (min - od) * 0.3; }
      }
      p.x += mx * speed * dt; p.z += mz * speed * dt;
      pushOut(p, T.r + 0.3, p.y - T.r);
      const hy = T.kamikaze && d.los ? eyeV.y : d.hover + Math.sin(t * 2 + d.ph) * 0.35;
      p.y += (hy - p.y) * Math.min(1, dt * (T.kamikaze ? 4 : 2));
      d.g.rotation.y = Math.atan2(dx, dz);
      if (T.kamikaze) d.g.rotation.x = -Math.atan2(eyeV.y - p.y, dist) * 0.8;
      for (const [ax, o, sp] of d.spin) o.rotation[ax] = t * sp;
      d.flash = Math.max(0, d.flash - dt);
      d.ringMat.color.setHex(d.flash > 0 ? 0xffffff : T.color);
    }
  }
  function fire(d, dist) {
    const p = d.g.position, T = d.T;
    const lead = dist / T.bolt * 0.55;
    const aim = new THREE.Vector3(P.pos.x + P.vel.x * lead, P.pos.y + 1.2, P.pos.z + P.vel.z * lead);
    const n = T.spread || 1, fan = T.boss ? 0.11 : 0.08;
    for (let i = 0; i < n; i++) {
      const dir = aim.clone().sub(p).normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      dir.addScaledVector(side, (i - (n - 1) / 2) * fan + (Math.random() - 0.5) * 0.05); dir.y += (Math.random() - 0.5) * 0.03; dir.normalize();
      const m = new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ color: T.color }));
      m.position.copy(p).addScaledVector(dir, T.r + 0.3); m.scale.set(1, 1, 3); if (T.boss) m.scale.multiplyScalar(1.6); m.lookAt(m.position.clone().add(dir));
      scene.add(m); bolts.push({ m, v: dir.multiplyScalar(T.bolt), dmg: T.dmg, life: 4, from: p.clone() });
    }
    if (dist < 50) sfx.beep(T.boss ? 120 : T === TYPES.heavy ? 180 : 320, 0.08, 'sawtooth', 0.08);
  }
  function updateBolts(dt) {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]; b.life -= dt;
      b.m.position.addScaledVector(b.v, dt);
      const q = b.m.position;
      const cy = Math.max(P.pos.y + 0.3, Math.min(P.pos.y + 1.6, q.y));
      const hitP = (q.x - P.pos.x) ** 2 + (q.z - P.pos.z) ** 2 + (q.y - cy) ** 2 < 0.55 ** 2;
      if (hitP) hurt(b.dmg, b.from);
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
    pickups.forEach(p => plot(p.m.position.x, p.m.position.z, p.kind === 'hp' ? '#5dffb0' : '#ffd23f', 5));
    drones.forEach(d => plot(d.g.position.x, d.g.position.z, '#' + d.T.color.toString(16).padStart(6, '0'), d.T.boss ? 14 : d.type === 'heavy' ? 10 : 7));
    c.fillStyle = '#e8ecff'; c.beginPath(); c.moveTo(R, R - 12); c.lineTo(R - 8, R + 8); c.lineTo(R + 8, R + 8); c.fill();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = now / 1000;
    if (kb.hit('Escape') || kb.hit('KeyP')) { if (state === 'play') pause(); else if (state === 'paused') resume(); }
    if (state === 'play') {
      updatePlayer(dt, t);
      if (breakT > 0) { breakT -= dt; if (breakT <= 0) nextWave(); }
      else {
        if (waveQueue.length) { spawnT -= dt; if (spawnT <= 0 && drones.length < 22) { spawnDrone(waveQueue.shift(), spawnPoint()); spawnT = 0.7; } }
        else if (!drones.length) { const bonus = 250 * wave; score += bonus; P.hp = Math.min(100, P.hp + 15); nadeCount = Math.min(MAX_NADES, nadeCount + 1); say(`WAVE ${wave} CLEARED  +${bonus}`, 2.4); breakT = 4; sfx.pickup(); }
      }
      if (comboT > 0) { comboT -= dt; if (comboT <= 0) combo = 0; }
      for (let i = pickups.length - 1; i >= 0; i--) {
        const pk = pickups[i]; pk.t -= dt; pk.m.rotation.y = t * 2; pk.m.position.y = 1.2 + Math.sin(t * 3) * 0.2;
        const near = Math.hypot(pk.m.position.x - P.pos.x, pk.m.position.z - P.pos.z) < 1.8;
        if (near && pk.kind === 'hp' && P.hp < 100) { P.hp = Math.min(100, P.hp + 25); sfx.pickup(); feedLine('Hull +25', '#5dffb0'); killMesh(pk.m); pickups.splice(i, 1); continue; }
        if (near && pk.kind === 'nade' && nadeCount < MAX_NADES) { nadeCount++; sfx.pickup(); feedLine('Grenade +1', '#ffd23f'); killMesh(pk.m); pickups.splice(i, 1); continue; }
        if (pk.t <= 0) { killMesh(pk.m); pickups.splice(i, 1); }
      }
    }
    if (state === 'play' || state === 'over') { updateDrones(dt, t); updateBolts(dt); updateNades(dt); }
    // fx
    for (let i = fxs.length - 1; i >= 0; i--) {
      const f = fxs[i]; f.t += dt; const k = Math.min(1, f.t / f.life); f.tick(k);
      if (k >= 1) { scene.remove(f.o); f.o.traverse(o => { if (o.geometry && o.geometry !== shockGeo && o.geometry !== beamGeo) o.geometry.dispose(); o.material?.dispose(); }); fxs.splice(i, 1); }
    }
    boomLight.intensity *= Math.exp(-dt * 9);
    for (let i = 0; i < SP; i++) {
      const s = sparks[i];
      if (s.life > 0) { s.life -= dt; s.v.y -= 14 * dt; s.p.addScaledVector(s.v, dt); if (s.life <= 0) s.p.y = -99; }
      spPos[i * 3] = s.p.x; spPos[i * 3 + 1] = s.p.y; spPos[i * 3 + 2] = s.p.z;
      const f = Math.max(0, Math.min(1, s.life * 3)); spCol[i * 3] = s.c.r * f; spCol[i * 3 + 1] = s.c.g * f; spCol[i * 3 + 2] = s.c.b * f;
    }
    spGeo.attributes.position.needsUpdate = true; spGeo.attributes.color.needsUpdate = true;
    map.animate(t, dt);

    // HUD
    if (state !== 'menu') {
      const wpn = WEAPONS[W.cur];
      $h('f-wave').textContent = Math.max(1, wave); $h('f-score').textContent = score.toLocaleString();
      $h('f-left').textContent = breakT > 0 ? 'NEXT WAVE INBOUND' : `${drones.length + waveQueue.length} HOSTILE`;
      $h('f-combo').textContent = combo > 1 ? `x${Math.min(5, combo)} COMBO` : '';
      $h('f-wname').textContent = `${W.cur === 'arc' ? '[1]' : '[2]'} ${wpn.name.toUpperCase()}`;
      $h('f-ammo').textContent = W.ammo[W.cur]; $h('f-mag').textContent = ` / ${wpn.mag}`;
      $h('f-nades').textContent = `GRENADES ${'●'.repeat(nadeCount)}${'○'.repeat(MAX_NADES - nadeCount)}`;
      $h('f-reload').textContent = W.swapT > 0 ? 'SWITCHING' : W.reloadT > 0 ? 'RELOADING' : W.ammo[W.cur] / wpn.mag <= 0.27 ? (isTouch ? 'LOW' : 'LOW · press R') : '';
      $h('f-hp').style.transform = `scaleX(${P.hp / 100})`; $h('f-hp').style.background = P.hp < 30 ? 'var(--coral)' : 'var(--mint)';
      if (boss) $h('f-boss').style.transform = `scaleX(${Math.max(0, boss.hp / boss.maxHp)})`;
      const g = W.cur === 'rail' ? 3 : 6 + spread * 500;
      cl[0].style.top = (-g - 9) + 'px'; cl[1].style.top = g + 'px'; cl[2].style.left = (-g - 9) + 'px'; cl[3].style.left = g + 'px';
      cl.forEach(i => { i.style.background = W.cur === 'rail' ? '#9fe9ff' : '#e8ecff'; });
      dmgFlash = Math.max(0, dmgFlash - dt); vign.style.opacity = Math.min(1, dmgFlash * 1.6 + (P.hp < 30 ? 0.25 : 0));
      if (hitm._t > 0) { hitm._t -= dt; if (hitm._t <= 0) hitm.style.opacity = 0; }
      if (dirInd._t > 0) { dirInd._t -= dt; if (dirInd._t <= 0) dirInd.style.opacity = 0; }
      if (centerT > 0) { centerT -= dt; if (centerT <= 0) center.textContent = ''; }
      drawRadar();
    }
    hud.style.visibility = state === 'menu' ? 'hidden' : 'visible';
    rig.visible = state !== 'menu';
    if (state === 'menu') { cam.position.set(Math.sin(t * 0.08) * 58, 98, Math.cos(t * 0.08) * 58); cam.lookAt(0, 4, 0); }
    renderer.render(scene, cam);
  }

  function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  raf = requestAnimationFrame(frame);
  setup();

  return {
    dispose() {
      cancelAnimationFrame(raf); kb.dispose();
      removeEventListener('resize', resize); removeEventListener('mousemove', onMove); removeEventListener('mouseup', onUp);
      document.removeEventListener('pointerlockchange', onLockChange); document.removeEventListener('pointerlockerror', onLockErr);
      if (document.pointerLockElement) document.exitPointerLock();
      disposeScene(scene, renderer);
    },
  };
}

function controlsHTML() {
  return isTouch
    ? `<div class="keys"><kbd>Left thumb</kbd><span>Move</span><kbd>Right thumb</kbd><span>Look</span><kbd>FIRE / JUMP / RELOAD</kbd><span>Right buttons</span><kbd>SWAP / NADE</kbd><span>Switch weapon, throw grenade</span></div>`
    : `<div class="keys"><kbd>Mouse</kbd><span>Look (click to capture)</span><kbd>Click</kbd><span>Fire (hold for auto)</span><kbd>W A S D</kbd><span>Move</span><kbd>Shift</kbd><span>Sprint</span><kbd>Space</kbd><span>Jump</span><kbd>1 / 2 / Q / wheel</kbd><span>Arc Rifle / Rail Lance</span><kbd>G / right-click</kbd><span>Grenade</span><kbd>R</kbd><span>Reload</span><kbd>Arrow keys</kbd><span>Look without the mouse</span><kbd>Esc</kbd><span>Pause</span></div>`;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
