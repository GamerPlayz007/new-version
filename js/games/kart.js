// NEON DRIFT GP — arcade kart racer. Six karts, three laps, drift-charged boosts and items.
import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { buildKart } from '../kart-model.js';
import { store, fmtTime, callsign } from '../store.js';
import { sfx } from '../sfx.js';
import { makeRenderer, el, menu, keyInput, touchPad, disposeScene, canvasTex, skyDome, isTouch } from './common.js';

const LAPS = 3, N = 1400, W = 26, CURB = 1.8, WALL = W / 2 + 7;
const MAX = 64, ACC = 30, BRAKE = 55, DRAG = 9, TURN = 1.85;
const ITEMS = { turbo: 'TURBO', pulse: 'PULSE', shield: 'SHIELD' };
const RIVALS = [
  ['MOTH', '#e8ecff', 0.985], ['KIRA-9', '#ff4f5e', 0.97], ['DUNE', '#5dffb0', 0.955], ['VEX', '#7c95ff', 0.94], ['ORCA', '#ffb02e', 0.925],
];

export function start(host, api) {
  const renderer = makeRenderer(host);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture; pm.dispose();
  scene.fog = new THREE.Fog(0x140a3a, 140, 620);
  scene.add(skyDome('#02041a', '#0b1a7a', '#ff4f5e'));
  const cam = new THREE.PerspectiveCamera(70, 1, 0.1, 2000);
  scene.add(new THREE.HemisphereLight(0x8fa4ff, 0x1a0b2e, 0.9));
  const sun = new THREE.DirectionalLight(0xffe6c0, 1.4); sun.position.set(-80, 120, 60); scene.add(sun);

  // ---------- track ----------
  const CP = [[0, -170], [110, -178], [196, -120], [205, -20], [140, 30], [95, 95], [150, 160], [80, 225], [-40, 215], [-110, 140], [-190, 120], [-225, 20], [-175, -90], [-90, -150]]
    .map(([x, z]) => new THREE.Vector3(x * 1.35, 0, z * 1.35));
  const curve = new THREE.CatmullRomCurve3(CP, true, 'centripetal');
  const P = curve.getSpacedPoints(N).slice(0, N);
  const T = [], S = [];
  for (let i = 0; i < N; i++) {
    const t = P[(i + 1) % N].clone().sub(P[(i - 1 + N) % N]).normalize();
    T.push(t); S.push(new THREE.Vector3(-t.z, 0, t.x)); // S = lateral (left of travel is negative)
  }
  const SEG = curve.getLength() / N;

  function ribbon(off0, off1, y, vScale, color) {
    const pos = [], uv = [], col = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N, p = P[k], s = S[k];
      pos.push(p.x + s.x * off0, y, p.z + s.z * off0, p.x + s.x * off1, y, p.z + s.z * off1);
      const v = i * SEG / vScale; uv.push(0, v, 1, v);
      if (color) { const c = color(k); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function wall(off, h) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N, p = P[k], s = S[k];
      const x = p.x + s.x * off, z = p.z + s.z * off;
      pos.push(x, 0, z, x, h, z); const v = i * SEG / 6; uv.push(v, 0, v, 1);
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  }

  const roadTex = canvasTex(256, 512, (x, w, h) => {
    x.fillStyle = '#14173a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${150 + Math.random() * 100},${160 + Math.random() * 90},255,${Math.random() * 0.06})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    x.fillStyle = '#e8ecff'; x.fillRect(8, 0, 6, h); x.fillRect(w - 14, 0, 6, h);
    x.fillStyle = 'rgba(232,236,255,.5)'; for (let y = 0; y < h; y += 128) { x.fillRect(w / 3 - 2, y, 4, 64); x.fillRect(2 * w / 3 - 2, y, 4, 64); }
  }, { repeat: true });
  const road = new THREE.Mesh(ribbon(-W / 2, W / 2, 0.03, 26), new THREE.MeshStandardMaterial({ map: roadTex, color: 0x8088b8, roughness: 0.6, metalness: 0.15 }));
  scene.add(road);
  const cA = new THREE.Color('#ff4f5e'), cB = new THREE.Color('#e8ecff');
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x220010, emissiveIntensity: 0.4 });
  scene.add(new THREE.Mesh(ribbon(-W / 2 - CURB, -W / 2, 0.05, 1, k => (Math.floor(k / 6) % 2 ? cA : cB)), curbMat));
  scene.add(new THREE.Mesh(ribbon(W / 2, W / 2 + CURB, 0.05, 1, k => (Math.floor(k / 6) % 2 ? cA : cB)), curbMat));
  const wallTex = canvasTex(256, 64, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,210,63,.95)'); g.addColorStop(0.12, 'rgba(255,210,63,.15)'); g.addColorStop(1, 'rgba(61,92,255,.35)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,210,63,.55)'; for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, h); x.lineTo(i + 14, h * 0.4); x.lineTo(i + 22, h * 0.4); x.lineTo(i + 8, h); x.fill(); }
  }, { repeat: true });
  const wallMat = new THREE.MeshBasicMaterial({ map: wallTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  scene.add(new THREE.Mesh(wall(-WALL, 1.4), wallMat), new THREE.Mesh(wall(WALL, 1.4), wallMat));

  const gridTex = canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = '#060a33'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(92,120,255,.45)'; x.lineWidth = 2; x.strokeRect(0, 0, w, h);
  }, { repeat: true });
  gridTex.repeat.set(140, 140);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: gridTex, roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; scene.add(ground);

  // start line + gantry
  const checker = canvasTex(256, 32, (x, w, h) => { for (let i = 0; i < w / 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#03061f' : '#e8ecff'; x.fillRect(i * 16, j * 16, 16, 16); } });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(W, 3), new THREE.MeshBasicMaterial({ map: checker }));
  line.rotation.x = -Math.PI / 2; line.position.copy(P[0]).setY(0.06); line.rotation.z = Math.atan2(T[0].x, T[0].z) + Math.PI / 2; scene.add(line);
  const gantry = new THREE.Group(); scene.add(gantry);
  gantry.position.copy(P[4]); gantry.rotation.y = Math.atan2(T[4].x, T[4].z);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x14172a, metalness: 0.7, roughness: 0.4 });
  for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(1, 11, 1), frameMat); post.position.set(sx * (W / 2 + 3), 5.5, 0); gantry.add(post); }
  const sign = new THREE.Mesh(new THREE.BoxGeometry(W + 8, 2.6, 0.8), new THREE.MeshBasicMaterial({
    map: canvasTex(1024, 96, (x, w, h) => { x.fillStyle = '#03061f'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd23f'; x.font = '700 54px Michroma, Arial Black, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('NEON DRIFT GP · S04', w / 2, h / 2 + 2); }),
  }));
  sign.position.y = 11; gantry.add(sign);
  const lights = [];
  for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), new THREE.MeshBasicMaterial({ color: 0x220a10 })); l.position.set((i - 1) * 2.2, 8.4, -0.5); gantry.add(l); lights.push(l); }

  // scenery: towers with lit edges, away from the track
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x070b30, metalness: 0.6, roughness: 0.5 });
  const edgeCols = [0xffd23f, 0xff4f5e, 0x3d5cff, 0x5ce1ff];
  const distToTrack = (x, z) => { let m = 1e9; for (let i = 0; i < N; i += 7) { const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
  for (let i = 0, made = 0; i < 400 && made < 70; i++) {
    const x = (Math.random() - 0.5) * 900, z = (Math.random() - 0.5) * 900;
    if (distToTrack(x, z) < WALL + 14) continue;
    const w = 8 + Math.random() * 18, h = 20 + Math.random() * 110, d = 8 + Math.random() * 18;
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, towerMat); m.position.set(x, h / 2, z); scene.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: edgeCols[made % 4] }));
    e.position.copy(m.position); scene.add(e); made++;
  }
  // arches over the track
  const archMat = new THREE.MeshBasicMaterial({ color: 0x5ce1ff });
  for (const i of [230, 560, 900, 1180]) {
    const a = new THREE.Mesh(new THREE.TorusGeometry(W / 2 + 4, 0.35, 8, 48, Math.PI), archMat);
    a.position.copy(P[i]); a.rotation.y = Math.atan2(T[i].x, T[i].z) + Math.PI / 2; scene.add(a);
  }

  // boost pads
  const padTex = canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = 'rgba(255,210,63,.18)'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd23f';
    for (let y = 0; y < h; y += 64) { x.beginPath(); x.moveTo(10, y + 50); x.lineTo(w / 2, y + 10); x.lineTo(w - 10, y + 50); x.lineTo(w - 10, y + 62); x.lineTo(w / 2, y + 24); x.lineTo(10, y + 62); x.fill(); }
  }, { repeat: true });
  const pads = [[120, -6], [430, 6], [700, 0], [1010, -6], [1250, 5]].map(([i, lat]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 9), new THREE.MeshBasicMaterial({ map: padTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(T[i].x, T[i].z) + Math.PI;
    m.position.copy(P[i]).addScaledVector(S[i], lat).setY(0.08); scene.add(m);
    return { i, lat };
  });

  // item cores
  const coreGeo = new THREE.IcosahedronGeometry(1.1, 0);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, wireframe: true });
  const coreIn = new THREE.MeshBasicMaterial({ color: 0xff4f5e, transparent: true, opacity: 0.55 });
  const cores = [];
  for (const i of [330, 800, 1120]) for (const lat of [-8.5, -3, 3, 8.5]) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(coreGeo, coreMat)); const inn = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), coreIn); g.add(inn);
    g.position.copy(P[i]).addScaledVector(S[i], lat).setY(1.4); scene.add(g);
    cores.push({ g, i, lat, down: 0 });
  }

  // ---------- karts ----------
  const shadowTex = canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const me = callsign();
  const roster = [[me, store.get('kartColor', '#ffd23f'), 1, true], ...RIVALS.map(r => [...r, false])];
  const karts = roster.map(([name, color, skill, isPlayer], slot) => {
    const model = buildKart(color, { glow: isPlayer ? 0xffd23f : 0x5ce1ff });
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.6), shadowMat); sh.rotation.x = -Math.PI / 2;
    scene.add(model.group, sh);
    const shield = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 14), new THREE.MeshBasicMaterial({ color: 0x5ce1ff, transparent: true, opacity: 0.18, depthWrite: false }));
    shield.visible = false; model.group.add(shield); shield.position.y = 0.9;
    return { name, color, skill, isPlayer, model, sh, shield, slot };
  });
  const player = karts[0];
  const gridOrder = [3, 0, 1, 2, 4, 5]; // player starts 4th

  function resetKarts() {
    karts.forEach((k, n) => {
      const slot = gridOrder[n];
      const row = Math.floor(slot / 2), idx = (N - 10 - row * 11) % N, lat = slot % 2 ? 4.5 : -4.5;
      k.pos = P[idx].clone().addScaledVector(S[idx], lat);
      k.heading = Math.atan2(T[idx].x, T[idx].z);
      k.speed = 0; k.y = 0; k.vy = 0; k.bump = new THREE.Vector3();
      k.idx = idx; k.dist = idx - N; k.lap = 0; k.lapStart = 0; k.bestLap = null; k.finish = null;
      k.drift = { on: false, dir: 0, charge: 0 }; k.boostT = 0; k.spinT = 0; k.spinVis = 0; k.shieldT = 0;
      k.item = null; k.rolling = 0; k.offroad = false; k.steer = 0; k.wallT = 0;
      k.ai = { lane: (Math.random() - 0.5) * 10, laneT: 2 + Math.random() * 3, itemT: 0 };
    });
  }

  // drift sparks
  const SP = 400, spPos = new Float32Array(SP * 3), spCol = new Float32Array(SP * 3), sparks = [];
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3)); spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  const spPts = new THREE.Points(spGeo, new THREE.PointsMaterial({ size: 0.45, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  spPts.frustumCulled = false; scene.add(spPts);
  for (let i = 0; i < SP; i++) sparks.push({ life: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, c: new THREE.Color() });
  let spHead = 0;
  const lvlCol = [null, new THREE.Color('#5ce1ff'), new THREE.Color('#ffd23f'), new THREE.Color('#ff4fd8')];
  function spark(x, y, z, vx, vy, vz, c) { const s = sparks[spHead]; spHead = (spHead + 1) % SP; Object.assign(s, { life: 0.45, x, y, z, vx, vy, vz }); s.c.copy(c); }

  // shock rings
  const rings = [];
  function shock(pos) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.15, 6, 32), new THREE.MeshBasicMaterial({ color: 0xff4f5e, transparent: true }));
    r.rotation.x = Math.PI / 2; r.position.copy(pos).setY(1); scene.add(r); rings.push({ r, t: 0 });
  }

  // ---------- HUD ----------
  const hud = el('div', 'ghud', null, host);
  const speedLines = el('div', '', null, hud);
  speedLines.style.cssText = 'position:absolute;inset:0;opacity:0;background:repeating-conic-gradient(from 0deg at 50% 55%,rgba(232,236,255,.16) 0 .6deg,transparent .6deg 5deg);-webkit-mask-image:radial-gradient(circle at 50% 55%,transparent 32%,#000 75%);mask-image:radial-gradient(circle at 50% 55%,transparent 32%,#000 75%);transition:opacity .2s';
  const tl = el('div', 'tl', `<div class="big"><span id="k-pos">4</span><small style="font-size:.45em">/6</small></div><div class="label" style="margin-top:6px">LAP <b id="k-lap">1/3</b></div><div class="num" id="k-time" style="font-size:1.1rem">0:00.00</div><div class="label">BEST <b id="k-best">--</b></div>`, hud);
  const tr = el('div', 'tr', `<div class="label">ITEM</div><div id="k-item" style="margin:6px 0 0 auto;width:110px;height:54px;border:1px solid var(--line);display:grid;place-items:center;font-family:var(--display);font-size:.8rem;color:var(--signal);background:rgba(3,6,31,.5)">—</div><div class="label" style="margin-top:6px">${isTouch ? 'ITEM button' : 'E to use'}</div>`, hud);
  const br = el('div', 'br', `<div class="big num"><span id="k-spd">0</span><small style="font-size:.4em"> km/h</small></div><div style="display:flex;gap:4px;justify-content:flex-end;margin-top:8px" id="k-charge"><i></i><i></i><i></i></div><div class="label" style="margin-top:6px">DRIFT CHARGE</div>`, hud);
  br.querySelectorAll('#k-charge i').forEach(i => i.style.cssText = 'width:34px;height:6px;background:var(--line);display:block');
  const bl = el('div', 'bl', null, hud);
  const mm = el('canvas', '', null, bl); mm.width = 300; mm.height = 300; mm.style.cssText = `width:${isTouch ? 110 : 150}px;height:${isTouch ? 110 : 150}px;display:block;${isTouch ? 'margin-bottom:90px' : ''}`;
  const center = el('div', 'center', '', hud);
  const $h = id => hud.querySelector('#' + id);
  const exitBtn = el('button', 'gx', 'Esc · Pause', host); exitBtn.type = 'button';
  exitBtn.addEventListener('click', () => pause());

  // minimap path
  const mmCtx = mm.getContext('2d');
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  P.forEach(p => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); });
  const sc = 260 / Math.max(maxX - minX, maxZ - minZ);
  const mx = x => 150 - (x - (minX + maxX) / 2) * sc, mz = z => 150 - (z - (minZ + maxZ) / 2) * sc;
  function drawMap() {
    mmCtx.clearRect(0, 0, 300, 300);
    mmCtx.fillStyle = 'rgba(3,6,31,.55)'; mmCtx.beginPath(); mmCtx.arc(150, 150, 148, 0, 7); mmCtx.fill();
    mmCtx.strokeStyle = 'rgba(232,236,255,.75)'; mmCtx.lineWidth = 7; mmCtx.beginPath();
    P.forEach((p, i) => (i ? mmCtx.lineTo(mx(p.x), mz(p.z)) : mmCtx.moveTo(mx(p.x), mz(p.z)))); mmCtx.closePath(); mmCtx.stroke();
    for (const k of [...karts].reverse()) {
      mmCtx.fillStyle = k.color; mmCtx.beginPath(); mmCtx.arc(mx(k.pos.x), mz(k.pos.z), k.isPlayer ? 11 : 7, 0, 7); mmCtx.fill();
      if (k.isPlayer) { mmCtx.strokeStyle = '#03061f'; mmCtx.lineWidth = 3; mmCtx.stroke(); }
    }
  }

  // ---------- input ----------
  const kb = keyInput();
  const tp = touchPad(host, [{ id: 'l', label: '◀', side: 'l' }, { id: 'r', label: '▶', side: 'l' }, { id: 'brake', label: 'BRAKE', side: 'r' }, { id: 'drift', label: 'DRIFT', side: 'r' }, { id: 'item', label: 'ITEM', side: 'r' }]);
  let itemTap = false;
  function playerInput() {
    const steer = (kb.has('KeyA', 'ArrowLeft') || tp.l ? 1 : 0) - (kb.has('KeyD', 'ArrowRight') || tp.r ? 1 : 0);
    const brake = kb.has('KeyS', 'ArrowDown') || !!tp.brake;
    const throttle = kb.has('KeyW', 'ArrowUp') || (isTouch && !brake);
    const item = kb.hit('KeyE') || kb.hit('KeyF') || (tp.item && !itemTap);
    itemTap = !!tp.item;
    return { steer, throttle, brake, drift: kb.has('Space', 'ShiftLeft', 'ShiftRight') || !!tp.drift, item };
  }

  // ---------- physics ----------
  const tmp = new THREE.Vector3();
  function nearest(k) {
    let best = k.idx, bd = 1e12;
    for (let o = -40; o <= 40; o++) {
      const i = (k.idx + o + N) % N; const d = (P[i].x - k.pos.x) ** 2 + (P[i].z - k.pos.z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function wrapA(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

  function step(k, inp, dt) {
    const boosting = k.boostT > 0;
    if (k.spinT > 0) {
      k.spinT -= dt; k.speed *= Math.exp(-dt * 2.5); k.spinVis += dt * 13; inp = { steer: 0, throttle: false, brake: false, drift: false, item: false };
      if (k.drift.on) k.drift.on = false;
    } else k.spinVis = 0;
    let max = MAX * k.skill;
    if (k.offroad && !boosting) max *= 0.5;
    if (boosting) max = MAX * 1.42;
    if (inp.throttle) k.speed += ACC * (boosting ? 2.2 : 1) * dt;
    else if (inp.brake) k.speed -= (k.speed > 0 ? BRAKE : ACC * 0.6) * dt;
    else k.speed -= Math.sign(k.speed) * Math.min(Math.abs(k.speed), DRAG * dt);
    if (boosting) k.speed += ACC * 1.5 * dt;
    if (k.speed > max) k.speed -= (k.speed - max) * Math.min(1, 2.2 * dt);
    k.speed = Math.max(-16, k.speed);
    k.boostT = Math.max(0, k.boostT - dt);
    k.shieldT = Math.max(0, k.shieldT - dt);

    // drifting
    const d = k.drift;
    if (!d.on && inp.drift && Math.abs(inp.steer) > 0.3 && k.speed > 22 && k.y === 0) {
      d.on = true; d.dir = Math.sign(inp.steer); d.charge = 0; k.vy = 5.5;
    }
    if (d.on && (!inp.drift || k.speed < 14)) {
      const lvl = d.charge >= 3.1 ? 3 : d.charge >= 1.9 ? 2 : d.charge >= 0.8 ? 1 : 0;
      if (lvl) { k.boostT = Math.max(k.boostT, [0, 0.55, 0.95, 1.5][lvl]); if (k.isPlayer) sfx.whoosh(); }
      d.on = false;
    }
    const sf = Math.min(1, Math.abs(k.speed) / 16) * Math.sign(k.speed || 1);
    let turn;
    if (d.on) {
      turn = (d.dir * 1.2 + inp.steer * 0.75) * 1.05;
      d.charge += dt * (inp.steer * d.dir > 0 ? 1.45 : 0.75);
    } else turn = inp.steer * TURN * (boosting ? 0.85 : 1);
    k.heading += turn * sf * dt;
    k.steer += (inp.steer - k.steer) * Math.min(1, dt * 10);

    const mA = k.heading - (d.on ? d.dir * 0.34 : 0);
    k.pos.x += Math.sin(mA) * k.speed * dt + k.bump.x * dt;
    k.pos.z += Math.cos(mA) * k.speed * dt + k.bump.z * dt;
    k.bump.multiplyScalar(Math.exp(-dt * 4));
    k.vy -= 26 * dt; k.y = Math.max(0, k.y + k.vy * dt); if (k.y === 0) k.vy = 0;

    // track bounds
    const prev = k.idx; k.idx = nearest(k);
    const p = P[k.idx], s = S[k.idx];
    const lat = (k.pos.x - p.x) * s.x + (k.pos.z - p.z) * s.z;
    k.lat = lat;
    k.offroad = Math.abs(lat) > W / 2 + CURB;
    const lim = WALL - 1.3;
    k.wallT = Math.max(0, k.wallT - dt);
    if (Math.abs(lat) > lim) {
      const sg = Math.sign(lat);
      k.pos.addScaledVector(s, -(lat - sg * lim));
      const into = Math.sin(mA) * s.x * sg + Math.cos(mA) * s.z * sg; // how head-on
      k.speed *= 1 - Math.min(0.5, Math.max(0.08, into * 0.9));
      k.bump.addScaledVector(s, -sg * 7);
      const along = Math.atan2(T[k.idx].x, T[k.idx].z), fw = Math.abs(wrapA(along - k.heading)) < Math.PI / 2 ? along : along + Math.PI;
      k.heading += wrapA(fw - k.heading) * 0.2;
      if (k.isPlayer && k.wallT === 0) { sfx.thud(); shake = 0.5; k.wallT = 0.3; }
    }

    // distance along course
    let di = k.idx - prev; if (di > N / 2) di -= N; if (di < -N / 2) di += N;
    const before = Math.floor(k.dist / N);
    k.dist += di;
    const after = Math.floor(k.dist / N);
    if (after > before && after >= 1 && after <= LAPS && !k.finish) {
      const lt = raceT - k.lapStart; k.lapStart = raceT;
      if (!k.bestLap || lt < k.bestLap) k.bestLap = lt;
      if (k.isPlayer) {
        if (after < LAPS) { flash(after === LAPS - 1 ? 'FINAL LAP' : `LAP ${after + 1}`); sfx.beep(990, 0.15); }
      }
      if (after >= LAPS) { k.finish = raceT; if (k.isPlayer) finishRace(); }
    }

    // pads
    for (const pd of pads) {
      let di2 = k.idx - pd.i; if (di2 > N / 2) di2 -= N; if (di2 < -N / 2) di2 += N;
      if (Math.abs(di2 * SEG) < 4.5 && Math.abs(lat - pd.lat) < 3.2 && k.boostT < 0.9) { k.boostT = 1.0; if (k.isPlayer) sfx.whoosh(); }
    }
    // item cores
    for (const c of cores) {
      if (c.down > 0) continue;
      if ((c.g.position.x - k.pos.x) ** 2 + (c.g.position.z - k.pos.z) ** 2 < 2.6 ** 2 && k.y < 2.5) {
        c.down = 3.5; c.g.visible = false;
        if (!k.item && !k.rolling) { k.rolling = k.isPlayer ? 0.9 : 0.5; if (k.isPlayer) sfx.pickup(); }
      }
    }
    if (k.rolling > 0) {
      k.rolling -= dt;
      if (k.rolling <= 0) {
        k.rolling = 0;
        const place = placeOf(k);
        const r = Math.random();
        k.item = place >= 4 ? (r < 0.55 ? 'turbo' : r < 0.85 ? 'pulse' : 'shield') : place === 1 ? (r < 0.5 ? 'shield' : r < 0.8 ? 'pulse' : 'turbo') : (r < 0.4 ? 'turbo' : r < 0.75 ? 'pulse' : 'shield');
        k.ai.itemT = 1 + Math.random() * 3;
      }
    }
    if (inp.item && k.item) useItem(k);
  }

  function useItem(k) {
    const it = k.item; k.item = null;
    if (it === 'turbo') { k.boostT = Math.max(k.boostT, 1.7); if (k.isPlayer) sfx.whoosh(); }
    else if (it === 'shield') { k.shieldT = 7; }
    else if (it === 'pulse') {
      // strike the nearest kart ahead
      let tgt = null, gap = 1e9;
      for (const o of karts) { if (o === k || o.finish) continue; const g = o.dist - k.dist; if (g > 0 && g < gap) { gap = g; tgt = o; } }
      if (!tgt) { for (const o of karts) { if (o === k) continue; const g = Math.abs(o.dist - k.dist); if (g < gap) { gap = g; tgt = o; } } }
      if (tgt && gap * SEG < 180) {
        shock(tgt.pos);
        if (tgt.shieldT > 0) { tgt.shieldT = 0; }
        else { tgt.spinT = 1.3; tgt.speed *= 0.45; }
        if (tgt.isPlayer || k.isPlayer) sfx.boom(0.35);
        if (tgt.isPlayer) flash(`PULSED BY ${k.name}`, 900);
      }
    }
  }

  function aiInput(k, dt) {
    const ai = k.ai;
    ai.laneT -= dt; if (ai.laneT <= 0) { ai.lane = (Math.random() - 0.5) * (W - 8); ai.laneT = 2 + Math.random() * 3; }
    const look = 14 + Math.floor(Math.max(0, k.speed) * 0.25);
    const ti = (k.idx + look) % N;
    tmp.copy(P[ti]).addScaledVector(S[ti], ai.lane);
    const desired = Math.atan2(tmp.x - k.pos.x, tmp.z - k.pos.z);
    const diff = wrapA(desired - k.heading);
    let steer = Math.max(-1, Math.min(1, diff * 2.4));
    const a2 = (k.idx + 45) % N;
    const curv = Math.acos(Math.max(-1, Math.min(1, T[k.idx].dot(T[a2]))));
    let tgt = MAX * k.skill * (1 - Math.min(curv, 1.2) * 0.3);
    const gap = (player.dist - k.dist) / N;
    tgt *= gap > 0 ? 1 + Math.min(gap * 0.5, 0.12) : 1 - Math.min(-gap * 0.45, 0.1);
    let drift = k.drift.on;
    if (!k.drift.on && Math.abs(diff) > 0.3 && k.speed > 34 && Math.random() < dt * 3) drift = true;
    if (k.drift.on && (Math.abs(diff) < 0.08 || k.drift.charge > 2.2)) drift = false;
    if (k.drift.on) steer = Math.sign(diff) === k.drift.dir ? 1 * k.drift.dir : -0.5 * k.drift.dir;
    let item = false;
    if (k.item) {
      ai.itemT -= dt;
      if (ai.itemT <= 0) {
        if (k.item === 'turbo') item = curv < 0.3;
        else if (k.item === 'pulse') item = karts.some(o => o !== k && o.dist > k.dist && (o.dist - k.dist) * SEG < 120);
        else item = true;
      }
    }
    return { steer, throttle: k.speed < tgt, brake: k.speed > tgt + 10, drift, item };
  }

  function collide() {
    for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d > 2.6 || d === 0) continue;
      const nx = dx / d, nz = dz / d, ov = (2.6 - d) / 2;
      a.pos.x -= nx * ov; a.pos.z -= nz * ov; b.pos.x += nx * ov; b.pos.z += nz * ov;
      a.bump.x -= nx * 5; a.bump.z -= nz * 5; b.bump.x += nx * 5; b.bump.z += nz * 5;
      const behind = a.dist < b.dist ? a : b; behind.speed *= 0.97;
      if ((a.isPlayer || b.isPlayer) && bumpT <= 0) { sfx.thud(); bumpT = 0.25; }
    }
  }

  const placeOf = k => 1 + karts.filter(o => o !== k && (o.finish != null ? (k.finish == null || o.finish < k.finish) : (k.finish == null && o.dist > k.dist))).length;

  // ---------- race flow ----------
  let state = 'menu', raceT = 0, countdown = 0, shake = 0, bumpT = 0, flashT = 0, wrongT = 0, endT = 0, raf = 0, last = performance.now();
  let engine = null, ui = null, pausedFrom = 'race';
  function flash(text, ms = 1200) { center.textContent = text; flashT = ms / 1000; }

  function begin() {
    ui?.close(); ui = null;
    resetKarts(); raceT = 0; countdown = 3.6; state = 'countdown'; endT = 0;
    lights.forEach(l => l.material.color.setHex(0x220a10));
    cores.forEach(c => { c.down = 0; c.g.visible = true; });
    if (!engine) engine = sfx.engine();
    snapCam();
  }
  function pause() {
    if (state !== 'race' && state !== 'countdown') return;
    pausedFrom = state; state = 'paused';
    ui = menu(host, {
      title: 'Paused', body: controlsHTML(),
      buttons: [['Resume', resume], ['Restart', begin, true], ['Exit to hub', () => api.exit(), true]],
    });
  }
  function resume() { ui?.close(); ui = null; state = pausedFrom; last = performance.now(); }
  function finishRace() {
    state = 'done'; endT = 0;
    flash(`${ordinal(placeOf(player))} PLACE`, 3000);
    sfx.beep(1320, 0.4, 'triangle');
    const races = store.get('races', 0) + 1; store.set('races', races);
    if (player.bestLap && (!store.get('kartBestLap') || player.bestLap < store.get('kartBestLap'))) store.set('kartBestLap', +player.bestLap.toFixed(2));
    if (!store.get('kartBestRace') || player.finish < store.get('kartBestRace')) store.set('kartBestRace', +player.finish.toFixed(2));
  }
  function results() {
    state = 'results';
    // estimate finish for anyone still racing from their pace
    const rows = karts.map(k => ({ k, t: k.finish ?? raceT + (LAPS * N - k.dist) * SEG / (MAX * k.skill * 0.85) })).sort((a, b) => a.t - b.t);
    const body = `<table>${rows.map((r, i) => `<tr class="${r.k.isPlayer ? 'you' : ''}"><td>${i + 1}</td><td>${esc(r.k.name)}</td><td>${r.k.finish != null ? fmtTime(r.t) : '+' + fmtTime(r.t - rows[0].t)}</td></tr>`).join('')}</table>
      <p>Best lap ${fmtTime(player.bestLap)}${store.get('kartBestLap') === +(player.bestLap || 0).toFixed(2) ? ' · new personal best' : ''}. Your result is on the season board.</p>`;
    ui = menu(host, { title: `You finished ${ordinal(placeOf(player))}`, body, buttons: [['Race again', begin], ['Exit to hub', () => api.exit(), true]] });
  }

  // camera
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function snapCam() {
    const f = new THREE.Vector3(Math.sin(player.heading), 0, Math.cos(player.heading));
    camPos.copy(player.pos).addScaledVector(f, -9).setY(4); camLook.copy(player.pos).addScaledVector(f, 5).setY(1.2);
    cam.position.copy(camPos); cam.lookAt(camLook);
  }
  function updateCam(dt, t) {
    const vh = player.heading + (player.drift.on ? player.drift.dir * 0.18 : 0);
    const f = tmp.set(Math.sin(vh), 0, Math.cos(vh));
    let back = 8.6, up = 3.7;
    if (state === 'done' || state === 'results') { const a = t * 0.4; f.set(Math.sin(a), 0, Math.cos(a)); back = 11; up = 4.5; }
    const want = player.pos.clone().addScaledVector(f, -back); want.y = up + player.y * 0.5;
    camPos.lerp(want, 1 - Math.exp(-dt * 7));
    const look = player.pos.clone().addScaledVector(tmp.set(Math.sin(player.heading), 0, Math.cos(player.heading)), 5); look.y = 1.3;
    camLook.lerp(look, 1 - Math.exp(-dt * 12));
    cam.position.copy(camPos);
    if (shake > 0) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 2); }
    cam.lookAt(camLook);
    const fov = 68 + Math.max(0, player.speed) / MAX * 7 + (player.boostT > 0 ? 9 : 0);
    cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 5)); cam.updateProjectionMatrix();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = now / 1000;
    bumpT -= dt;
    if (kb.hit('Escape') || kb.hit('KeyP')) { if (state === 'paused') resume(); else pause(); }

    if (state === 'countdown') {
      const prev = Math.ceil(countdown);
      countdown -= dt;
      const c = Math.ceil(countdown);
      if (c !== prev && c >= 1 && c <= 3) { center.textContent = String(c); flashT = 0.9; sfx.beep(520, 0.18); lights[3 - c].material.color.setHex(0xff4f5e); }
      if (countdown <= 0) {
        state = 'race'; flash('GO', 800); sfx.beep(1040, 0.35);
        lights.forEach(l => l.material.color.setHex(0xffd23f));
        if (kb.has('KeyW', 'ArrowUp') || isTouch) player.boostT = 0.7; // rocket start
        karts.forEach(k => { k.lapStart = 0; });
      }
    }
    if (state === 'race' || state === 'done') {
      raceT += dt;
      for (const k of karts) {
        const inp = k.isPlayer ? (state === 'done' ? aiInput(k, dt) : playerInput()) : aiInput(k, dt);
        step(k, inp, dt);
      }
      collide();
      if (state === 'done') { endT += dt; if (endT > 3.2) results(); }
      // wrong way
      const fwd = Math.sin(player.heading) * T[player.idx].x + Math.cos(player.heading) * T[player.idx].z;
      wrongT = fwd < -0.3 && player.speed > 4 ? wrongT + dt : 0;
      if (wrongT > 1 && flashT <= 0) center.textContent = 'WRONG WAY';
      else if (wrongT === 0 && center.textContent === 'WRONG WAY') center.textContent = '';
    }
    if (flashT > 0) { flashT -= dt; if (flashT <= 0 && center.textContent !== 'WRONG WAY') center.textContent = ''; }

    // visuals
    for (const k of karts) {
      const g = k.model.group;
      g.position.set(k.pos.x, k.y + Math.sin(t * 20 + k.slot) * 0.02 * Math.min(1, k.speed / 20), k.pos.z);
      g.rotation.set(0, k.heading + (k.drift.on ? k.drift.dir * 0.38 : 0) + k.spinVis, -k.steer * 0.06 * Math.min(1, k.speed / MAX) - (k.drift.on ? k.drift.dir * 0.08 : 0));
      k.model.animate(dt, k.speed, k.steer, k.boostT > 0 ? 1 : 0);
      k.sh.position.set(k.pos.x, 0.07, k.pos.z); k.sh.rotation.z = k.heading;
      k.shield.visible = k.shieldT > 0; if (k.shieldT > 0) k.shield.material.opacity = 0.12 + Math.sin(t * 8) * 0.06;
      // sparks
      if (k.drift.on && k.y === 0) {
        const lvl = k.drift.charge >= 3.1 ? 3 : k.drift.charge >= 1.9 ? 2 : k.drift.charge >= 0.8 ? 1 : 0;
        if (lvl) for (const sx of [-1, 1]) {
          tmp.set(sx * 1.0, 0.15, -1.1).applyEuler(g.rotation).add(g.position);
          for (let n = 0; n < 2; n++) spark(tmp.x, tmp.y, tmp.z, (Math.random() - 0.5) * 6 - Math.sin(k.heading) * 4, 2 + Math.random() * 4, (Math.random() - 0.5) * 6 - Math.cos(k.heading) * 4, lvlCol[lvl]);
        }
      }
    }
    for (let i = 0; i < SP; i++) {
      const s = sparks[i];
      if (s.life > 0) { s.life -= dt; s.vy -= 18 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.life <= 0) s.y = -99; }
      spPos[i * 3] = s.x; spPos[i * 3 + 1] = s.y; spPos[i * 3 + 2] = s.z;
      const f = Math.max(0, s.life / 0.45); spCol[i * 3] = s.c.r * f; spCol[i * 3 + 1] = s.c.g * f; spCol[i * 3 + 2] = s.c.b * f;
    }
    spGeo.attributes.position.needsUpdate = true; spGeo.attributes.color.needsUpdate = true;
    for (const c of cores) { c.g.rotation.y = t * 1.6; c.g.rotation.x = t * 0.7; if (c.down > 0) { c.down -= dt; if (c.down <= 0) c.g.visible = true; } }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.t += dt; r.r.scale.setScalar(1 + r.t * 14); r.r.material.opacity = 1 - r.t / 0.6;
      if (r.t > 0.6) { scene.remove(r.r); r.r.geometry.dispose(); r.r.material.dispose(); rings.splice(i, 1); }
    }
    padTex.offset.y = -t * 1.5;

    // HUD
    if (state !== 'menu') {
      $h('k-pos').textContent = placeOf(player);
      $h('k-lap').textContent = `${Math.min(LAPS, Math.max(1, Math.floor(player.dist / N) + 1))}/${LAPS}`;
      $h('k-time').textContent = fmtTime(state === 'countdown' ? 0 : (player.finish ?? raceT));
      $h('k-best').textContent = fmtTime(player.bestLap);
      $h('k-spd').textContent = Math.round(Math.max(0, player.speed) * 3.1);
      const ch = player.drift.on ? player.drift.charge : 0;
      hud.querySelectorAll('#k-charge i').forEach((i, n) => { const th = [0.8, 1.9, 3.1][n]; i.style.background = ch >= th ? ['#5ce1ff', '#ffd23f', '#ff4fd8'][n] : 'var(--line)'; });
      $h('k-item').textContent = player.rolling > 0 ? Object.values(ITEMS)[Math.floor(t * 14) % 3] : player.item ? ITEMS[player.item] : '—';
      speedLines.style.opacity = player.boostT > 0 ? 1 : 0;
      drawMap();
      engine?.set(Math.max(0, player.speed) / (MAX * 1.4), player.boostT > 0);
    }
    updateCam(dt, t);
    renderer.render(scene, cam);
  }

  function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  resetKarts(); snapCam();
  raf = requestAnimationFrame(frame);

  ui = menu(host, {
    title: 'Neon Drift GP',
    body: `<p>Three laps around the Chroma circuit against five rivals. Hold drift through a corner until the sparks turn yellow or pink, then let go for a boost. Fly through item cores for Turbo, Pulse, or Shield.</p>${controlsHTML()}`,
    buttons: [['Start race', begin], ['Exit to hub', () => api.exit(), true]],
  });

  return {
    dispose() {
      cancelAnimationFrame(raf); removeEventListener('resize', resize); kb.dispose(); engine?.stop();
      disposeScene(scene, renderer);
    },
  };
}

function controlsHTML() {
  return isTouch
    ? `<div class="keys"><kbd>◀ ▶</kbd><span>Steer (auto-throttle)</span><kbd>DRIFT</kbd><span>Hold while steering</span><kbd>ITEM</kbd><span>Use your item</span></div>`
    : `<div class="keys"><kbd>W / ↑</kbd><span>Accelerate</span><kbd>S / ↓</kbd><span>Brake / reverse</span><kbd>A D / ← →</kbd><span>Steer</span><kbd>Space / Shift</kbd><span>Hop and drift (hold)</span><kbd>E</kbd><span>Use item</span><kbd>Esc</kbd><span>Pause</span></div>`;
}
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10] || 'th');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
