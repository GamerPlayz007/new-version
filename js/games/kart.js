// NEON DRIFT GP — arcade kart racer. Six karts, three laps, two tracks, drift-charged boosts and items.
import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { buildKart } from '../kart-model.js';
import { store, fmtTime, callsign } from '../store.js';
import { sfx } from '../sfx.js';
import { makeRenderer, el, menu, keyInput, touchPad, disposeScene, canvasTex, isTouch } from './common.js';
import { TRACKS, buildTrack, N, W, CURB, WALL } from './kart-tracks.js';

const LAPS = 3;
const MAX = 64, ACC = 30, BRAKE = 55, DRAG = 9, TURN = 1.85, GRAV = 24;
const ITEMS = { turbo: 'TURBO', pulse: 'PULSE', shield: 'SHIELD', mine: 'MINE' };
const RIVALS = [
  ['MOTH', '#e8ecff', 0.985], ['KIRA-9', '#ff4f5e', 0.97], ['DUNE', '#5dffb0', 0.955], ['VEX', '#7c95ff', 0.94], ['ORCA', '#ffb02e', 0.925],
];
const LEVELS = {
  rookie: { name: 'Rookie', skill: 0.9, rb: 0.6, items: 0.6 },
  pro: { name: 'Pro', skill: 1, rb: 1, items: 1 },
  elite: { name: 'Elite', skill: 1.04, rb: 1.35, items: 1.3 },
};

export function start(host, api) {
  const renderer = makeRenderer(host);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture; pm.dispose();
  const cam = new THREE.PerspectiveCamera(70, 1, 0.1, 3000);
  const hemi = new THREE.HemisphereLight(0x8fa4ff, 0x1a0b2e, 0.9); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe6c0, 1.4); sun.position.set(-80, 120, 60); scene.add(sun);

  let trackId = store.get('kartTrack', 'chroma'); if (!TRACKS[trackId]) trackId = 'chroma';
  let level = store.get('kartLevel', 'pro'); if (!LEVELS[level]) level = 'pro';
  let TR = null, P, T, S, SEG;

  function loadTrack(id) {
    if (TR) { scene.remove(TR.group); TR.dispose(); }
    trackId = id; store.set('kartTrack', id);
    TR = buildTrack(id); scene.add(TR.group);
    ({ P, T, S, SEG } = TR);
    const night = TR.def.theme === 'night';
    scene.fog = night ? new THREE.Fog(TR.fogCol, 140, 640) : new THREE.Fog(TR.fogCol, 220, 1100);
    hemi.color.set(night ? 0x8fa4ff : 0xffb38a); hemi.groundColor.set(night ? 0x1a0b2e : 0x2a1040);
    sun.color.set(night ? 0xffe6c0 : 0xffa060); sun.position.set(night ? -80 : 0, night ? 120 : 40, night ? 60 : -200);
    mines.splice(0).forEach(m => { scene.remove(m.g); });
    resetKarts(); snapCam();
  }

  // ---------- karts ----------
  const shadowTex = canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const me = callsign();
  const roster = [[me, store.get('kartColor', '#ffd23f'), 1, true], ...RIVALS.map(r => [...r, false])];
  const karts = roster.map(([name, color, skill, isPlayer], slot) => {
    const model = buildKart(color, { glow: isPlayer ? 0xffd23f : 0x5ce1ff });
    model.group.rotation.order = 'YXZ';
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.6), shadowMat); sh.rotation.x = -Math.PI / 2;
    scene.add(model.group, sh);
    const shield = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 14), new THREE.MeshBasicMaterial({ color: 0x5ce1ff, transparent: true, opacity: 0.18, depthWrite: false }));
    shield.visible = false; model.group.add(shield); shield.position.y = 0.9;
    return { name, color, base: skill, skill, isPlayer, model, sh, shield, slot };
  });
  const player = karts[0];
  const gridOrder = [3, 0, 1, 2, 4, 5]; // player starts 4th

  function resetKarts() {
    const L = LEVELS[level];
    karts.forEach((k, n) => {
      const slot = gridOrder[n];
      const row = Math.floor(slot / 2), idx = (N - 10 - row * 11) % N, lat = slot % 2 ? 4.5 : -4.5;
      k.skill = k.isPlayer ? 1 : k.base * L.skill;
      k.pos = P[idx].clone().addScaledVector(S[idx], lat);
      k.heading = Math.atan2(T[idx].x, T[idx].z);
      k.speed = 0; k.wy = P[idx].y; k.vy = 0; k.air = false; k.airT = 0; k.bump = new THREE.Vector3();
      k.idx = idx; k.dist = idx - N; k.lapStart = 0; k.bestLap = null; k.finish = null;
      k.drift = { on: false, dir: 0, charge: 0 }; k.boostT = 0; k.spinT = 0; k.spinVis = 0; k.shieldT = 0;
      k.item = null; k.rolling = 0; k.offroad = false; k.steer = 0; k.wallT = 0; k.pitch = 0;
      k.ai = { lane: (Math.random() - 0.5) * 10, laneT: 2 + Math.random() * 3, itemT: 0 };
    });
  }

  // drift sparks + dust
  const SP = 500, spPos = new Float32Array(SP * 3), spCol = new Float32Array(SP * 3), sparks = [];
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3)); spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  const spPts = new THREE.Points(spGeo, new THREE.PointsMaterial({ size: 0.45, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  spPts.frustumCulled = false; scene.add(spPts);
  for (let i = 0; i < SP; i++) sparks.push({ life: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, c: new THREE.Color(), max: 0.45 });
  let spHead = 0;
  const lvlCol = [null, new THREE.Color('#5ce1ff'), new THREE.Color('#ffd23f'), new THREE.Color('#ff4fd8')];
  const dustCol = new THREE.Color('#5c6cff');
  function spark(x, y, z, vx, vy, vz, c, life = 0.45) { const s = sparks[spHead]; spHead = (spHead + 1) % SP; Object.assign(s, { life, max: life, x, y, z, vx, vy, vz }); s.c.copy(c); }

  // shock rings
  const rings = [];
  function shock(pos, color = 0xff4f5e) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.15, 6, 32), new THREE.MeshBasicMaterial({ color, transparent: true }));
    r.rotation.x = Math.PI / 2; r.position.copy(pos); r.position.y += 1; scene.add(r); rings.push({ r, t: 0 });
  }

  // mines
  const mines = [];
  const mineGeo = new THREE.CylinderGeometry(0.9, 1.1, 0.4, 12), mineMat = new THREE.MeshStandardMaterial({ color: 0x1b1f3a, metalness: 0.7, roughness: 0.3 });
  const mineLight = new THREE.MeshBasicMaterial({ color: 0xff4f5e });
  function dropMine(k) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(mineGeo, mineMat));
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), mineLight); l.position.y = 0.3; g.add(l);
    const back = new THREE.Vector3(-Math.sin(k.heading), 0, -Math.cos(k.heading));
    g.position.copy(k.pos).addScaledVector(back, 3.6); g.position.y = k.wy + 0.25;
    scene.add(g); mines.push({ g, l, owner: k, arm: 0.6 });
  }

  // ---------- HUD ----------
  const hud = el('div', 'ghud', null, host);
  const speedLines = el('div', '', null, hud);
  speedLines.style.cssText = 'position:absolute;inset:0;opacity:0;background:repeating-conic-gradient(from 0deg at 50% 55%,rgba(232,236,255,.16) 0 .6deg,transparent .6deg 5deg);-webkit-mask-image:radial-gradient(circle at 50% 55%,transparent 32%,#000 75%);mask-image:radial-gradient(circle at 50% 55%,transparent 32%,#000 75%);transition:opacity .2s';
  el('div', 'tl', `<div class="big"><span id="k-pos">4</span><small style="font-size:.45em">/6</small></div><div class="label" style="margin-top:6px">LAP <b id="k-lap">1/3</b></div><div class="num" id="k-time" style="font-size:1.1rem">0:00.00</div><div class="label">BEST <b id="k-best">--</b></div><div class="label" id="k-track" style="margin-top:6px"></div>`, hud);
  el('div', 'tr', `<div style="display:flex;flex-direction:column;align-items:flex-end"><div class="label">ITEM</div><div id="k-item" style="margin-top:6px;width:110px;height:54px;border:1px solid var(--line);display:grid;place-items:center;font-family:var(--display);font-size:.8rem;color:var(--signal);background:rgba(3,6,31,.5)">—</div><div class="label" style="margin-top:6px">${isTouch ? 'ITEM button' : 'E to use'}</div></div>`, hud);
  const br = el('div', 'br', `<div class="big num"><span id="k-spd">0</span><small style="font-size:.4em"> km/h</small></div><div style="display:flex;gap:4px;justify-content:flex-end;margin-top:8px" id="k-charge"><i></i><i></i><i></i></div><div class="label" style="margin-top:6px">DRIFT CHARGE</div>`, hud);
  br.querySelectorAll('#k-charge i').forEach(i => i.style.cssText = 'width:34px;height:6px;background:var(--line);display:block');
  if (isTouch) br.style.bottom = '110px';
  const bl = el('div', 'bl', null, hud);
  const mm = el('canvas', '', null, bl); mm.width = 300; mm.height = 300; mm.style.cssText = `width:${isTouch ? 110 : 150}px;height:${isTouch ? 110 : 150}px;display:block;${isTouch ? 'margin-bottom:90px' : ''}`;
  const center = el('div', 'center', '', hud);
  const sub = el('div', '', '', hud); sub.style.cssText = 'position:absolute;left:50%;top:52%;transform:translateX(-50%);font-family:var(--mono);font-size:.9rem;letter-spacing:.14em;color:var(--signal);text-align:center;text-shadow:0 0 12px rgba(0,0,0,.8)';
  const $h = id => hud.querySelector('#' + id);
  const exitBtn = el('button', 'gx', isTouch ? 'Pause' : 'Esc · Pause', host); exitBtn.type = 'button';
  exitBtn.addEventListener('click', () => pause());

  const mmCtx = mm.getContext('2d');
  let mmX, mmZ;
  function mapScale() {
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    P.forEach(p => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); });
    const sc = 250 / Math.max(maxX - minX, maxZ - minZ);
    mmX = x => 150 - (x - (minX + maxX) / 2) * sc; mmZ = z => 150 - (z - (minZ + maxZ) / 2) * sc;
  }
  function drawMap() {
    mmCtx.clearRect(0, 0, 300, 300);
    mmCtx.fillStyle = 'rgba(3,6,31,.55)'; mmCtx.beginPath(); mmCtx.arc(150, 150, 148, 0, 7); mmCtx.fill();
    // draw low parts first, then high parts on top so bridges read correctly
    let lo = 1e9, hi = -1e9; P.forEach(p => { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); });
    mmCtx.lineCap = 'round';
    for (let i = 0; i < N; i += 4) {
      const a = P[i], b = P[(i + 4) % N]; const h = (a.y - lo) / (hi - lo || 1);
      mmCtx.strokeStyle = `rgba(${200 + h * 55},${210 + h * 20},255,${0.55 + h * 0.4})`; mmCtx.lineWidth = 6 + h * 4;
      mmCtx.beginPath(); mmCtx.moveTo(mmX(a.x), mmZ(a.z)); mmCtx.lineTo(mmX(b.x), mmZ(b.z)); mmCtx.stroke();
    }
    for (const m of mines) { mmCtx.fillStyle = '#ff4f5e'; mmCtx.fillRect(mmX(m.g.position.x) - 3, mmZ(m.g.position.z) - 3, 6, 6); }
    for (const k of [...karts].reverse()) {
      mmCtx.fillStyle = k.color; mmCtx.beginPath(); mmCtx.arc(mmX(k.pos.x), mmZ(k.pos.z), k.isPlayer ? 11 : 7, 0, 7); mmCtx.fill();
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
  function groundAt(k) {
    const i = k.idx, p = P[i], t = T[i];
    const f = Math.hypot(t.x, t.z) || 1;
    const along = ((k.pos.x - p.x) * t.x + (k.pos.z - p.z) * t.z) / f;
    const j = along >= 0 ? (i + 1) % N : (i - 1 + N) % N;
    return p.y + (P[j].y - p.y) * Math.min(1, Math.abs(along) / SEG);
  }
  const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

  function step(k, inp, dt) {
    const boosting = k.boostT > 0;
    if (k.spinT > 0) {
      k.spinT -= dt; k.speed *= Math.exp(-dt * 2.5); k.spinVis += dt * 13; inp = { steer: 0, throttle: false, brake: false, drift: false, item: false };
      k.drift.on = false;
    } else k.spinVis = 0;
    let max = MAX * k.skill;
    if (k.offroad && !boosting) max *= 0.5;
    if (boosting) max = MAX * 1.42;
    const grip = k.air ? 0.15 : 1;
    if (inp.throttle) k.speed += ACC * (boosting ? 2.2 : 1) * dt * grip;
    else if (inp.brake) k.speed -= (k.speed > 0 ? BRAKE : ACC * 0.6) * dt * grip;
    else if (!k.air) k.speed -= Math.sign(k.speed) * Math.min(Math.abs(k.speed), DRAG * dt);
    if (boosting) k.speed += ACC * 1.5 * dt;
    if (k.speed > max) k.speed -= (k.speed - max) * Math.min(1, 2.2 * dt);
    k.speed = Math.max(-16, k.speed);
    k.boostT = Math.max(0, k.boostT - dt);
    k.shieldT = Math.max(0, k.shieldT - dt);

    // drifting
    const d = k.drift;
    if (!d.on && inp.drift && Math.abs(inp.steer) > 0.3 && k.speed > 22 && !k.air) {
      d.on = true; d.dir = Math.sign(inp.steer); d.charge = 0; k.vy += 5.5; k.air = true; k.hop = true;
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
      if (!k.air) d.charge += dt * (inp.steer * d.dir > 0 ? 1.45 : 0.75);
    } else turn = inp.steer * TURN * (boosting ? 0.85 : 1);
    k.heading += turn * sf * dt * (k.air && !k.hop ? 0.35 : 1);
    k.steer += (inp.steer - k.steer) * Math.min(1, dt * 10);

    const mA = k.heading - (d.on ? d.dir * 0.34 : 0);
    k.pos.x += Math.sin(mA) * k.speed * dt + k.bump.x * dt;
    k.pos.z += Math.cos(mA) * k.speed * dt + k.bump.z * dt;
    k.bump.multiplyScalar(Math.exp(-dt * 4));

    // track bounds
    const prev = k.idx; k.idx = nearest(k);
    const p = P[k.idx], s = S[k.idx];
    const lat = (k.pos.x - p.x) * s.x + (k.pos.z - p.z) * s.z;
    k.lat = lat;
    k.offroad = Math.abs(lat) > W / 2 + CURB && !k.air;
    const lim = WALL - 1.3;
    k.wallT = Math.max(0, k.wallT - dt);
    if (Math.abs(lat) > lim) {
      const sg = Math.sign(lat);
      k.pos.addScaledVector(s, -(lat - sg * lim));
      const into = Math.abs(Math.sin(mA) * s.x + Math.cos(mA) * s.z);
      k.speed *= 1 - Math.min(0.5, Math.max(0.08, into * 0.9));
      k.bump.addScaledVector(s, -sg * 7);
      const along = Math.atan2(T[k.idx].x, T[k.idx].z), fw = Math.abs(wrapA(along - k.heading)) < Math.PI / 2 ? along : along + Math.PI;
      k.heading += wrapA(fw - k.heading) * 0.2;
      if (k.isPlayer && k.wallT === 0) { sfx.thud(); shake = 0.5; k.wallT = 0.3; }
    }

    // vertical: follow the road, leave it over crests, land with a thump
    const g = groundAt(k);
    if (k.air) {
      k.vy -= GRAV * dt; k.wy += k.vy * dt; k.airT += dt;
      if (k.wy <= g) {
        const hard = k.vy < -9 && !k.hop;
        k.wy = g; k.vy = 0; k.air = false;
        if (hard) { k.speed *= 0.96; if (k.isPlayer) { shake = 0.35; sfx.thud(); } if (k.airT > 0.7) { k.boostT = Math.max(k.boostT, 0.6); if (k.isPlayer) flash('BIG AIR · BOOST', 900, true); } }
        k.hop = false; k.airT = 0;
      }
    } else {
      const ballistic = k.wy + (k.vy - GRAV * dt) * dt;
      const tvy = (g - k.wy) / Math.max(dt, 1e-3);
      if (g < ballistic - 0.03 && k.vy > 2 && k.speed > 30) { k.air = true; k.hop = false; k.airT = 0; k.vy -= GRAV * dt; k.wy += k.vy * dt; }
      else { k.vy = Math.max(-30, Math.min(30, tvy)); k.wy = g; }
    }
    // body pitch follows the road slope
    const slope = Math.asin(Math.max(-1, Math.min(1, T[k.idx].y)));
    const facing = Math.cos(k.heading) * T[k.idx].z + Math.sin(k.heading) * T[k.idx].x >= 0 ? 1 : -1;
    k.pitch += (-slope * facing - k.pitch) * Math.min(1, dt * (k.air ? 2 : 10));

    // distance along course
    let di = k.idx - prev; if (di > N / 2) di -= N; if (di < -N / 2) di += N;
    const before = Math.floor(k.dist / N);
    k.dist += di;
    const after = Math.floor(k.dist / N);
    if (after > before && after >= 1 && after <= LAPS && !k.finish) {
      const lt = raceT - k.lapStart; k.lapStart = raceT;
      const wasBest = k.bestLap;
      if (!k.bestLap || lt < k.bestLap) k.bestLap = lt;
      if (k.isPlayer) {
        if (after < LAPS) { flash(after === LAPS - 1 ? 'FINAL LAP' : `LAP ${after + 1}`); sfx.beep(990, 0.15); }
        subText(`LAP ${fmtTime(lt)}${wasBest ? (lt < wasBest ? '  ·  BEST' : `  ·  +${(lt - wasBest).toFixed(2)}`) : ''}`);
      }
      if (after >= LAPS) { k.finish = raceT; if (k.isPlayer) finishRace(); }
    }

    // pads
    for (const pd of TR.pads) {
      let di2 = k.idx - pd.i; if (di2 > N / 2) di2 -= N; if (di2 < -N / 2) di2 += N;
      if (Math.abs(di2 * SEG) < 4.5 && Math.abs(lat - pd.lat) < 3.2 && k.boostT < 0.9 && !k.air) { k.boostT = 1.0; if (k.isPlayer) sfx.whoosh(); }
    }
    // item cores
    for (const c of TR.cores) {
      if (c.down > 0) continue;
      if ((c.g.position.x - k.pos.x) ** 2 + (c.g.position.z - k.pos.z) ** 2 < 2.6 ** 2 && Math.abs(k.wy + 1 - c.g.position.y) < 3) {
        c.down = 3.5; c.g.visible = false;
        if (!k.item && !k.rolling) { k.rolling = k.isPlayer ? 0.9 : 0.5; if (k.isPlayer) sfx.pickup(); }
      }
    }
    if (k.rolling > 0) {
      k.rolling -= dt;
      if (k.rolling <= 0) {
        k.rolling = 0;
        const place = placeOf(k), r = Math.random();
        k.item = place >= 4 ? (r < 0.5 ? 'turbo' : r < 0.8 ? 'pulse' : r < 0.9 ? 'shield' : 'mine')
          : place === 1 ? (r < 0.4 ? 'shield' : r < 0.75 ? 'mine' : r < 0.9 ? 'pulse' : 'turbo')
          : (r < 0.35 ? 'turbo' : r < 0.65 ? 'pulse' : r < 0.85 ? 'mine' : 'shield');
        k.ai.itemT = (1 + Math.random() * 3) / LEVELS[level].items;
      }
    }
    if (inp.item && k.item) useItem(k);
  }

  function hit(tgt, by, what) {
    if (tgt.shieldT > 0) { tgt.shieldT = 0; shock(tgt.model.group.position, 0x5ce1ff); return; }
    tgt.spinT = 1.3; tgt.speed *= 0.45;
    if (tgt.isPlayer || by?.isPlayer) sfx.boom(0.35);
    if (tgt.isPlayer) flash(by && by !== tgt ? `${what} · ${by.name}` : what, 900);
    else if (by?.isPlayer) subText(`HIT ${tgt.name}`);
  }

  function useItem(k) {
    const it = k.item; k.item = null;
    if (it === 'turbo') { k.boostT = Math.max(k.boostT, 1.7); if (k.isPlayer) sfx.whoosh(); }
    else if (it === 'shield') { k.shieldT = 7; }
    else if (it === 'mine') { dropMine(k); }
    else if (it === 'pulse') {
      let tgt = null, gap = 1e9;
      for (const o of karts) { if (o === k || o.finish) continue; const g = o.dist - k.dist; if (g > 0 && g < gap) { gap = g; tgt = o; } }
      if (!tgt) for (const o of karts) { if (o === k) continue; const g = Math.abs(o.dist - k.dist); if (g < gap) { gap = g; tgt = o; } }
      if (tgt && gap * SEG < 180) { shock(tgt.model.group.position); hit(tgt, k, 'PULSED'); }
    }
  }

  function aiInput(k, dt) {
    const ai = k.ai, L = LEVELS[level];
    ai.laneT -= dt; if (ai.laneT <= 0) { ai.lane = (Math.random() - 0.5) * (W - 8); ai.laneT = 2 + Math.random() * 3; }
    // steer around mines that are just ahead
    for (const m of mines) {
      const dx = m.g.position.x - k.pos.x, dz = m.g.position.z - k.pos.z;
      const ahead = dx * Math.sin(k.heading) + dz * Math.cos(k.heading);
      if (ahead > 0 && ahead < 30 && Math.abs(dx * Math.cos(k.heading) - dz * Math.sin(k.heading)) < 3) {
        const p = P[k.idx], s = S[k.idx]; const mLat = (m.g.position.x - p.x) * s.x + (m.g.position.z - p.z) * s.z;
        ai.lane = mLat > 0 ? mLat - 6 : mLat + 6; ai.laneT = 1;
      }
    }
    const look = 14 + Math.floor(Math.max(0, k.speed) * 0.25);
    const ti = (k.idx + look) % N;
    tmp.copy(P[ti]).addScaledVector(S[ti], ai.lane);
    const desired = Math.atan2(tmp.x - k.pos.x, tmp.z - k.pos.z);
    const diff = wrapA(desired - k.heading);
    let steer = Math.max(-1, Math.min(1, diff * 2.4));
    const a2 = (k.idx + 45) % N;
    const t1 = T[k.idx], t2 = T[a2];
    const curv = Math.acos(Math.max(-1, Math.min(1, (t1.x * t2.x + t1.z * t2.z) / ((Math.hypot(t1.x, t1.z) * Math.hypot(t2.x, t2.z)) || 1))));
    let tgt = MAX * k.skill * (1 - Math.min(curv, 1.2) * 0.3);
    const gap = (player.dist - k.dist) / N;
    tgt *= gap > 0 ? 1 + Math.min(gap * 0.5 * L.rb, 0.12 * L.rb) : 1 - Math.min(-gap * 0.45 / L.rb, 0.1 / L.rb);
    let drift = k.drift.on;
    if (!k.drift.on && Math.abs(diff) > 0.3 && k.speed > 34 && Math.random() < dt * 3) drift = true;
    if (k.drift.on && (Math.abs(diff) < 0.08 || k.drift.charge > 2.2)) drift = false;
    if (k.drift.on) steer = Math.sign(diff) === k.drift.dir ? k.drift.dir : -0.5 * k.drift.dir;
    let item = false;
    if (k.item) {
      ai.itemT -= dt;
      if (ai.itemT <= 0) {
        if (k.item === 'turbo') item = curv < 0.3;
        else if (k.item === 'pulse') item = karts.some(o => o !== k && o.dist > k.dist && (o.dist - k.dist) * SEG < 120);
        else if (k.item === 'mine') item = karts.some(o => o !== k && o.dist < k.dist && (k.dist - o.dist) * SEG < 60);
        else item = true;
      }
    }
    return { steer, throttle: k.speed < tgt, brake: k.speed > tgt + 10, drift, item };
  }

  function collide() {
    for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      if (Math.abs(a.wy - b.wy) > 2.5) continue; // bridge over road
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d > 2.6 || d === 0) continue;
      const nx = dx / d, nz = dz / d, ov = (2.6 - d) / 2;
      a.pos.x -= nx * ov; a.pos.z -= nz * ov; b.pos.x += nx * ov; b.pos.z += nz * ov;
      a.bump.x -= nx * 5; a.bump.z -= nz * 5; b.bump.x += nx * 5; b.bump.z += nz * 5;
      const behind = a.dist < b.dist ? a : b; behind.speed *= 0.97;
      if ((a.isPlayer || b.isPlayer) && bumpT <= 0) { sfx.thud(); bumpT = 0.25; }
    }
    for (let i = mines.length - 1; i >= 0; i--) {
      const m = mines[i];
      for (const k of karts) {
        if (m.owner === k && m.arm > 0) continue;
        if ((m.g.position.x - k.pos.x) ** 2 + (m.g.position.z - k.pos.z) ** 2 < 2.2 ** 2 && Math.abs(m.g.position.y - k.wy) < 2) {
          shock(m.g.position, 0xffd23f); hit(k, m.owner, 'MINE'); scene.remove(m.g); mines.splice(i, 1); break;
        }
      }
    }
  }

  const placeOf = k => 1 + karts.filter(o => o !== k && (o.finish != null ? (k.finish == null || o.finish < k.finish) : (k.finish == null && o.dist > k.dist))).length;

  // ---------- race flow ----------
  let state = 'menu', raceT = 0, countdown = 0, shake = 0, bumpT = 0, flashT = 0, subT = 0, wrongT = 0, endT = 0, raf = 0, last = performance.now();
  let engine = null, ui = null, pausedFrom = 'race', hype = 0;
  function flash(text, ms = 1200) { center.textContent = text; flashT = ms / 1000; }
  function subText(text, ms = 1800) { sub.textContent = text; subT = ms / 1000; }

  function begin() {
    ui?.close(); ui = null;
    resetKarts(); raceT = 0; countdown = 3.6; state = 'countdown'; endT = 0;
    mines.splice(0).forEach(m => scene.remove(m.g));
    TR.lights.forEach(l => l.material.color.setHex(0x220a10));
    TR.cores.forEach(c => { c.down = 0; c.g.visible = true; });
    $h('k-track').textContent = `${TR.def.name} · ${LEVELS[level].name}`;
    if (!engine) engine = sfx.engine();
    snapCam();
  }
  function pause() {
    if (state !== 'race' && state !== 'countdown') return;
    pausedFrom = state; state = 'paused';
    ui = menu(host, {
      title: 'Paused', body: controlsHTML(),
      buttons: [['Resume', resume], ['Restart', begin, true], ['Change track', setup, true], ['Exit to hub', () => api.exit(), true]],
    });
  }
  function resume() { ui?.close(); ui = null; state = pausedFrom; last = performance.now(); }
  function finishRace() {
    state = 'done'; endT = 0; hype = 1;
    flash(`${ordinal(placeOf(player))} PLACE`, 3000);
    sfx.beep(1320, 0.4, 'triangle');
    store.set('races', store.get('races', 0) + 1);
    if (player.bestLap) {
      const bl = +player.bestLap.toFixed(2);
      if (!store.get('kartBestLap') || bl < store.get('kartBestLap')) store.set('kartBestLap', bl);
      const key = `kartBest_${trackId}`;
      player.newRecord = !store.get(key) || bl < store.get(key);
      if (player.newRecord) store.set(key, bl);
    }
  }
  function results() {
    state = 'results';
    const rows = karts.map(k => ({ k, t: k.finish ?? raceT + (LAPS * N - k.dist) * SEG / (MAX * k.skill * 0.85) })).sort((a, b) => a.t - b.t);
    const body = `<table>${rows.map((r, i) => `<tr class="${r.k.isPlayer ? 'you' : ''}"><td>${i + 1}</td><td>${esc(r.k.name)}</td><td>${r.k.finish != null ? fmtTime(r.t) : '+' + fmtTime(r.t - rows[0].t)}</td></tr>`).join('')}</table>
      <p>${TR.def.name} · ${LEVELS[level].name}. Best lap ${fmtTime(player.bestLap)}${player.newRecord ? ' · new track record' : ` · track record ${fmtTime(store.get(`kartBest_${trackId}`))}`}.</p>`;
    ui = menu(host, { title: `You finished ${ordinal(placeOf(player))}`, body, buttons: [['Race again', begin], ['Change track', setup, true], ['Exit to hub', () => api.exit(), true]] });
  }

  // track + difficulty picker
  function setup() {
    ui?.close(); state = 'menu'; hype = 0;
    const trackBtns = Object.entries(TRACKS).map(([id, t]) => `<button type="button" class="opt" data-track="${id}" aria-pressed="${id === trackId}"><b>${t.name}</b><span>${t.blurb}</span><em>Record ${fmtTime(store.get(`kartBest_${id}`))}</em></button>`).join('');
    const lvlBtns = Object.entries(LEVELS).map(([id, l]) => `<button type="button" class="chip" data-level="${id}" aria-pressed="${id === level}">${l.name}</button>`).join('');
    ui = menu(host, {
      title: 'Neon Drift GP',
      body: `<p>Three laps against five rivals. Hold drift through a corner until the sparks turn yellow or pink, then let go for a boost. Big air over a crest gives a boost on landing.</p>
        <div class="label">Track</div><div class="opts">${trackBtns}</div>
        <div class="label">Rivals</div><div class="chips">${lvlBtns}</div>${controlsHTML()}`,
      buttons: [['Start race', begin], ['Exit to hub', () => api.exit(), true]],
    });
    ui.root.querySelectorAll('[data-track]').forEach(b => b.addEventListener('click', () => {
      ui.root.querySelectorAll('[data-track]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      if (b.dataset.track !== trackId) { loadTrack(b.dataset.track); mapScale(); }
    }));
    ui.root.querySelectorAll('[data-level]').forEach(b => b.addEventListener('click', () => {
      ui.root.querySelectorAll('[data-level]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      level = b.dataset.level; store.set('kartLevel', level); resetKarts();
    }));
  }

  // camera
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function snapCam() {
    if (!player.pos) return;
    const f = new THREE.Vector3(Math.sin(player.heading), 0, Math.cos(player.heading));
    camPos.copy(player.pos).addScaledVector(f, -9); camPos.y = player.wy + 4;
    camLook.copy(player.pos).addScaledVector(f, 5); camLook.y = player.wy + 1.2;
    cam.position.copy(camPos); cam.lookAt(camLook);
  }
  function updateCam(dt, t) {
    const vh = player.heading + (player.drift.on ? player.drift.dir * 0.18 : 0);
    const f = tmp.set(Math.sin(vh), 0, Math.cos(vh));
    let back = 8.6, up = 3.7;
    if (state === 'menu') { const a = t * 0.25; f.set(Math.sin(a), 0, Math.cos(a)); back = 16; up = 6; }
    else if (state === 'done' || state === 'results') { const a = t * 0.4; f.set(Math.sin(a), 0, Math.cos(a)); back = 11; up = 4.5; }
    const want = player.pos.clone().addScaledVector(f, -back); want.y = player.wy + up;
    camPos.lerp(want, 1 - Math.exp(-dt * 7));
    camPos.y = Math.max(camPos.y, player.wy + 1.5);
    const look = player.pos.clone().addScaledVector(tmp.set(Math.sin(player.heading), 0, Math.cos(player.heading)), 5); look.y = player.wy + 1.3;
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
      if (c !== prev && c >= 1 && c <= 3) { center.textContent = String(c); flashT = 0.9; sfx.beep(520, 0.18); TR.lights[3 - c].material.color.setHex(0xff4f5e); }
      if (countdown <= 0) {
        state = 'race'; flash('GO', 800); sfx.beep(1040, 0.35); hype = 1;
        TR.lights.forEach(l => l.material.color.setHex(0xffd23f));
        if (kb.has('KeyW', 'ArrowUp') || isTouch) { player.boostT = 0.7; subText('ROCKET START'); }
        karts.forEach(k => { k.lapStart = 0; });
      }
    }
    if (state === 'race' || state === 'done') {
      raceT += dt;
      for (const k of karts) step(k, k.isPlayer && state === 'race' ? playerInput() : aiInput(k, dt), dt);
      collide();
      if (state === 'done') { endT += dt; if (endT > 3.2) results(); }
      const fwd = Math.sin(player.heading) * T[player.idx].x + Math.cos(player.heading) * T[player.idx].z;
      wrongT = fwd < -0.3 && player.speed > 4 ? wrongT + dt : 0;
      if (wrongT > 1 && flashT <= 0) center.textContent = 'WRONG WAY';
      else if (wrongT === 0 && center.textContent === 'WRONG WAY') center.textContent = '';
    }
    if (flashT > 0) { flashT -= dt; if (flashT <= 0 && center.textContent !== 'WRONG WAY') center.textContent = ''; }
    if (subT > 0) { subT -= dt; if (subT <= 0) sub.textContent = ''; }
    hype = Math.max(0, hype - dt * 0.15);

    // visuals
    for (const k of karts) {
      const g = k.model.group;
      g.position.set(k.pos.x, k.wy + (k.air ? 0 : Math.sin(t * 20 + k.slot) * 0.02 * Math.min(1, k.speed / 20)), k.pos.z);
      g.rotation.set(k.pitch, k.heading + (k.drift.on ? k.drift.dir * 0.38 : 0) + k.spinVis, -k.steer * 0.06 * Math.min(1, k.speed / MAX) - (k.drift.on ? k.drift.dir * 0.08 : 0));
      k.model.animate(dt, k.speed, k.steer, k.boostT > 0 ? 1 : 0);
      const gy = k.idx != null ? groundAt(k) : k.wy;
      k.sh.position.set(k.pos.x, gy + 0.08, k.pos.z); k.sh.rotation.z = k.heading;
      k.sh.material.opacity = 1; k.sh.scale.setScalar(Math.max(0.5, 1 - (k.wy - gy) * 0.08));
      k.shield.visible = k.shieldT > 0; if (k.shieldT > 0) k.shield.material.opacity = 0.12 + Math.sin(t * 8) * 0.06;
      if (k.drift.on && !k.air) {
        const lvl = k.drift.charge >= 3.1 ? 3 : k.drift.charge >= 1.9 ? 2 : k.drift.charge >= 0.8 ? 1 : 0;
        if (lvl) for (const sx of [-1, 1]) {
          tmp.set(sx * 1.0, 0.15, -1.1).applyEuler(g.rotation).add(g.position);
          for (let n = 0; n < 2; n++) spark(tmp.x, tmp.y, tmp.z, (Math.random() - 0.5) * 6 - Math.sin(k.heading) * 4, 2 + Math.random() * 4, (Math.random() - 0.5) * 6 - Math.cos(k.heading) * 4, lvlCol[lvl]);
        }
      }
      if (k.offroad && k.speed > 15 && Math.random() < 0.6) {
        tmp.set((Math.random() - 0.5) * 2, 0.2, -1.4).applyEuler(g.rotation).add(g.position);
        spark(tmp.x, tmp.y, tmp.z, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, dustCol, 0.6);
      }
    }
    for (let i = 0; i < SP; i++) {
      const s = sparks[i];
      if (s.life > 0) { s.life -= dt; s.vy -= 18 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.life <= 0) s.y = -99; }
      spPos[i * 3] = s.x; spPos[i * 3 + 1] = s.y; spPos[i * 3 + 2] = s.z;
      const f = Math.max(0, s.life / (s.max || 0.45)); spCol[i * 3] = s.c.r * f; spCol[i * 3 + 1] = s.c.g * f; spCol[i * 3 + 2] = s.c.b * f;
    }
    spGeo.attributes.position.needsUpdate = true; spGeo.attributes.color.needsUpdate = true;
    for (const c of TR.cores) { c.g.rotation.y = t * 1.6; c.g.rotation.x = t * 0.7; if (c.down > 0) { c.down -= dt; if (c.down <= 0) c.g.visible = true; } }
    for (const m of mines) { m.arm -= dt; m.l.visible = Math.sin(t * 10) > 0; m.g.rotation.y += dt; }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.t += dt; r.r.scale.setScalar(1 + r.t * 14); r.r.material.opacity = 1 - r.t / 0.6;
      if (r.t > 0.6) { scene.remove(r.r); r.r.geometry.dispose(); r.r.material.dispose(); rings.splice(i, 1); }
    }
    TR.animate(t, dt, hype);

    if (state !== 'menu') {
      $h('k-pos').textContent = placeOf(player);
      $h('k-lap').textContent = `${Math.min(LAPS, Math.max(1, Math.floor(player.dist / N) + 1))}/${LAPS}`;
      $h('k-time').textContent = fmtTime(state === 'countdown' ? 0 : (player.finish ?? raceT));
      $h('k-best').textContent = fmtTime(player.bestLap);
      $h('k-spd').textContent = Math.round(Math.max(0, player.speed) * 3.1);
      const ch = player.drift.on ? player.drift.charge : 0;
      hud.querySelectorAll('#k-charge i').forEach((i, n) => { const th = [0.8, 1.9, 3.1][n]; i.style.background = ch >= th ? ['#5ce1ff', '#ffd23f', '#ff4fd8'][n] : 'var(--line)'; });
      $h('k-item').textContent = player.rolling > 0 ? Object.values(ITEMS)[Math.floor(t * 14) % 4] : player.item ? ITEMS[player.item] : '—';
      speedLines.style.opacity = player.boostT > 0 ? 1 : 0;
      drawMap();
      engine?.set(Math.max(0, player.speed) / (MAX * 1.4), player.boostT > 0);
    }
    updateCam(dt, t);
    renderer.render(scene, cam);
  }

  function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  loadTrack(trackId); mapScale();
  raf = requestAnimationFrame(frame);
  setup();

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
    : `<div class="keys"><kbd>W / ↑</kbd><span>Accelerate</span><kbd>S / ↓</kbd><span>Brake / reverse</span><kbd>A D / ← →</kbd><span>Steer</span><kbd>Space / Shift</kbd><span>Hop and drift (hold)</span><kbd>E</kbd><span>Use item: Turbo, Pulse, Shield, Mine</span><kbd>Esc</kbd><span>Pause</span></div>`;
}
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10] || 'th');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
