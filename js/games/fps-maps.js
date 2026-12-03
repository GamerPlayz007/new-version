// Map builders for Gridlock. Both maps share one street grid (so drone routing works the same),
// but fill the blocks differently: Sector 7 with towers, Dockyard with container stacks.
import * as THREE from 'three';
import { canvasTex, skyDome } from './common.js';

export const CELL = 60, BLOCK = 44, HALF = 3;
export const BOUND = (HALF + 0.5) * CELL + 6;

export const MAPS = {
  sector7: { name: 'Sector 7', blurb: 'Night downtown. Tall towers, a monorail overhead, parked hover cars for cover.' },
  dockyard: { name: 'Dockyard', blurb: 'Container port under sodium lights. Tight aisles, stacked cover, cranes overhead.' },
};

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();

export function buildMap(id) {
  const group = new THREE.Group();
  const boxes = []; // {x0,x1,z0,z1,h}
  const anim = [];
  const add = (...o) => { group.add(...o); return o[0]; };
  // static geometry is merged into one mesh per material, which keeps draw calls low
  const buckets = new Map(), _mx = new THREE.Matrix4();
  function merge(geo, mats, x, y, z, ry = 0, line = false) {
    geo.applyMatrix4(_mx.makeRotationY(ry).setPosition(x, y, z));
    const idx = geo.index, nV = geo.attributes.position.count;
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: idx ? idx.count : nV, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = Array.isArray(mats) ? mats[gr.materialIndex] : mats;
      let b = buckets.get(mat); if (!b) buckets.set(mat, b = { line, pos: [], nor: [], uv: [], idx: [], n: 0 });
      b.pos.push(...geo.attributes.position.array);
      if (!line) { b.nor.push(...geo.attributes.normal.array); b.uv.push(...geo.attributes.uv.array); }
      for (let k = gr.start; k < gr.start + gr.count; k++) b.idx.push(b.n + (idx ? idx.getX(k) : k));
      b.n += nV;
    }
    geo.dispose();
  }
  function flush() {
    for (const [mat, b] of buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      if (!b.line) { g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); }
      g.setIndex(b.idx);
      add(b.line ? new THREE.LineSegments(g, mat) : new THREE.Mesh(g, mat));
    }
    buckets.clear();
  }
  const box = (cx, cz, w, d, h, extra = {}) => { const b = { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, h, ...extra }; boxes.push(b); return b; };
  const ints = [];
  for (let a = -HALF - 1; a <= HALF; a++) for (let b = -HALF - 1; b <= HALF; b++) ints.push(new THREE.Vector2(a * CELL + 30, b * CELL + 30));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const dock = id === 'dockyard';

  // sky
  add(dock ? skyDome('#05030f', '#2a1630', '#ff7a2a') : skyDome('#01020f', '#0b1a7a', '#ff4f5e'));

  // ---------- ground with streets ----------
  const SPAN = CELL * (HALF * 2 + 3);
  const tile = canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = dock ? '#1a1820' : '#05081f'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    const b = w * BLOCK / CELL, o = (w - b) / 2;
    if (dock) {
      x.strokeStyle = 'rgba(255,190,60,.7)'; x.lineWidth = 4; x.strokeRect(o - 8, o - 8, b + 16, b + 16);
      x.fillStyle = 'rgba(255,190,60,.5)'; for (let i = 0; i < w; i += 40) { x.fillRect(i, 2, 22, 4); x.fillRect(2, i, 4, 22); }
    } else {
      x.fillStyle = 'rgba(255,210,63,.55)'; for (let i = 0; i < w; i += 44) { x.fillRect(i, 2, 22, 4); x.fillRect(2, i, 4, 22); }
    }
  }, { repeat: true });
  tile.repeat.set(SPAN / CELL, SPAN / CELL); tile.offset.set(0.5, 0.5);
  const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN), new THREE.MeshStandardMaterial({ map: tile, roughness: 0.85, metalness: 0.2 })));
  ground.rotation.x = -Math.PI / 2;

  // crosswalks at every intersection (instanced)
  const cwTex = canvasTex(128, 32, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = dock ? 'rgba(255,190,60,.8)' : 'rgba(232,236,255,.75)'; for (let i = 4; i < w; i += 16) x.fillRect(i, 0, 9, h); });
  const cw = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(12, 3.2), new THREE.MeshBasicMaterial({ map: cwTex, transparent: true, depthWrite: false }), ints.length * 4));
  let ci = 0;
  for (const p of ints) for (const [dx, dz, rot] of [[0, 7.8, 0], [0, -7.8, 0], [7.8, 0, 1], [-7.8, 0, 1]]) {
    q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, rot ? Math.PI / 2 : 0)); m4.compose(v3.set(p.x + dx, 0.03, p.y + dz), q, sc.set(1, 1, 1)); cw.setMatrixAt(ci++, m4);
  }

  // street lamps + light pools
  const lampCol = dock ? 0xffa040 : 0x9fe9ff;
  const pole = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.15, 8, 6), new THREE.MeshStandardMaterial({ color: 0x1a1f45 }), ints.length));
  const head = add(new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.25, 1.8), new THREE.MeshBasicMaterial({ color: lampCol }), ints.length));
  const poolTex = canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const pool = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: poolTex, color: lampCol, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), ints.length));
  ints.forEach((p, i) => {
    m4.makeTranslation(p.x + 7.5, 4, p.y + 7.5); pole.setMatrixAt(i, m4);
    m4.makeTranslation(p.x + 7.5, 8, p.y + 6.8); head.setMatrixAt(i, m4);
    q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)); m4.compose(v3.set(p.x + 7.5, dock ? 0.04 : 0.22, p.y + 6), q, sc.set(1, 1, 1)); pool.setMatrixAt(i, m4);
  });

  const coverMat = new THREE.MeshStandardMaterial({ color: dock ? 0x3a3340 : 0x1b2160, roughness: 0.6, metalness: 0.4, emissive: dock ? 0x0a0604 : 0x050826 });
  const coverEdge = new THREE.LineBasicMaterial({ color: 0xffd23f });
  function cover(cx, cz, w, d, h) {
    const g = new THREE.BoxGeometry(w, h, d);
    merge(new THREE.EdgesGeometry(g), coverEdge, cx, h / 2, cz, 0, true);
    merge(g, coverMat, cx, h / 2, cz);
    box(cx, cz, w, d, h, { cover: true });
  }
  // plaza cover (same in both maps, so you always know the spawn)
  for (const [x, z, w, d, h] of [[-9, -6, 6, 1.2, 1.3], [9, 6, 6, 1.2, 1.3], [-6, 10, 1.2, 6, 1.3], [6, -10, 1.2, 6, 1.3], [0, 0, 3, 3, 2.4], [-14, 14, 3, 3, 1.3], [14, -14, 3, 3, 1.3]]) cover(x, z, w, d, h);
  const plazaRing = add(new THREE.Mesh(new THREE.RingGeometry(17, 17.4, 64), new THREE.MeshBasicMaterial({ color: 0xffd23f })));
  plazaRing.rotation.x = -Math.PI / 2; plazaRing.position.y = dock ? 0.03 : 0.22;

  if (dock) buildDock(); else buildCity();

  // ---------- Sector 7 ----------
  function buildCity() {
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
      x.fillStyle = 'rgba(0,0,0,.35)'; for (let r = 0; r < 16; r += 4) x.fillRect(0, r * 16, w, 2);
    }, { repeat: true }));
    const sideMats = facades.map(t => new THREE.MeshStandardMaterial({ color: 0x8890c0, map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.7, metalness: 0.2 }));
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x0b0f33, roughness: 0.9 });
    const shopTex = canvasTex(256, 64, (x, w, h) => {
      x.fillStyle = '#05061a'; x.fillRect(0, 0, w, h);
      const c = ['#ff4f5e', '#5ce1ff', '#ffd23f', '#5dffb0', '#ff4fd8'];
      for (let i = 0; i < w; i += 64) { x.fillStyle = c[Math.floor(Math.random() * c.length)]; x.globalAlpha = 0.85; x.fillRect(i + 4, 6, 56, 8); x.globalAlpha = 0.35; x.fillRect(i + 6, 20, 52, h - 24); }
      x.globalAlpha = 1;
    }, { repeat: true });
    const shopMat = new THREE.MeshBasicMaterial({ map: shopTex });
    const propMat = new THREE.MeshStandardMaterial({ color: 0x232a60, metalness: 0.6, roughness: 0.5 });
    const redA = new THREE.MeshBasicMaterial({ color: 0xff4f5e }), redB = redA.clone();
    let nb = 0;
    const swMat = new THREE.MeshStandardMaterial({ color: 0x0e1342, roughness: 0.8 });

    function building(cx, cz, w, d, h) {
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.attributes.uv;
      for (let i = 0; i < 24; i++) {
        const face = Math.floor(i / 4); if (face === 2 || face === 3) continue;
        const sx = face < 2 ? d / 10 : w / 10; uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * h / 12);
      }
      g.clearGroups(); g.addGroup(0, 12, 0); g.addGroup(12, 12, 1); g.addGroup(24, 12, 0);
      merge(g, [sideMats[Math.floor(Math.random() * 4)], roofMat], cx, h / 2, cz);
      box(cx, cz, w, d, h);
      // storefront band at street level
      const sg = new THREE.BoxGeometry(w + 0.3, 4.2, d + 0.3);
      const suv = sg.attributes.uv; for (let i = 0; i < 24; i++) { const face = Math.floor(i / 4); const sx = face < 2 ? d / 16 : w / 16; suv.setXY(i, suv.getX(i) * sx, suv.getY(i)); }
      merge(sg, shopMat, cx, 2.1, cz);
      // rooftop clutter
      const n = 1 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        const k = Math.random();
        if (k < 0.5) merge(new THREE.BoxGeometry(rnd(2, 5), rnd(1, 2.5), rnd(2, 5)), propMat, cx + rnd(-w / 3, w / 3), h + 0.8, cz + rnd(-d / 3, d / 3));
        else if (k < 0.8) { const tx = cx + rnd(-w / 3, w / 3), tz = cz + rnd(-d / 3, d / 3); merge(new THREE.CylinderGeometry(1.6, 1.6, 3.5, 12), propMat, tx, h + 3.2, tz); for (const lx of [-1, 1]) merge(new THREE.BoxGeometry(0.2, 1.6, 0.2), propMat, tx + lx, h + 0.8, tz); }
        else { const ax = cx + rnd(-w / 4, w / 4), az = cz + rnd(-d / 4, d / 4); merge(new THREE.CylinderGeometry(0.08, 0.12, 10, 5), propMat, ax, h + 5, az); merge(new THREE.SphereGeometry(0.4, 6, 5), nb++ % 2 ? redA : redB, ax, h + 10.2, az); }
      }
    }
    for (let i = -HALF; i <= HALF; i++) for (let j = -HALF; j <= HALF; j++) {
      const cx = i * CELL, cz = j * CELL;
      // sidewalk slab
      merge(new THREE.BoxGeometry(BLOCK + 4, 0.18, BLOCK + 4), swMat, cx, 0.09, cz); box(cx, cz, BLOCK + 4, BLOCK + 4, 0.18, { slab: true });
      if (i === 0 && j === 0) continue;
      const edge = Math.max(Math.abs(i), Math.abs(j)) === HALF;
      const adj = Math.abs(i) + Math.abs(j) === 1;
      const H = () => ((adj ? 30 : 14) + Math.random() * 56) * (edge ? 1.5 : 1);
      const r = Math.random();
      if (r < 0.3) building(cx, cz, BLOCK, BLOCK, H());
      else if (r < 0.65) { const ax = Math.random() < 0.5; for (const s of [-1, 1]) ax ? building(cx + s * 11.25, cz, 21.5, BLOCK, H()) : building(cx, cz + s * 11.25, BLOCK, 21.5, H()); }
      else for (const sx of [-1, 1]) for (const sz of [-1, 1]) building(cx + sx * 11.25, cz + sz * 11.25, 21.5, 21.5, H());
    }
    anim.push(t => { redA.visible = Math.sin(t * 3) > 0; redB.visible = !redA.visible; });

    // neon signs
    const words = ['NULLSPACE', 'NOODLE 24H', 'HOTEL ZERO', 'ARC', 'GRIDLOCK', 'OPEN', 'SECTOR 7', 'KX-7', 'RAMEN', 'CLINIC'];
    const signs = [];
    for (let i = -HALF; i <= HALF; i++) for (let j = -HALF; j <= HALF; j++) {
      if ((i === 0 && j === 0) || Math.random() > 0.6) continue;
      const cx = i * CELL, cz = j * CELL;
      const word = words[Math.floor(Math.random() * words.length)];
      const c = ['#ffd23f', '#ff4f5e', '#5ce1ff', '#5dffb0'][Math.floor(Math.random() * 4)];
      const tex = canvasTex(512, 128, (x, w, h) => { x.fillStyle = 'rgba(3,6,31,.85)'; x.fillRect(0, 0, w, h); x.strokeStyle = c; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = c; x.font = '700 60px Michroma, Arial Black, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(word, w / 2, h / 2 + 3); });
      const s = add(new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true })));
      const side = Math.floor(Math.random() * 4), y = 8 + Math.random() * 8, o = BLOCK / 2 + 0.25;
      if (side === 0) s.position.set(cx, y, cz + o); else if (side === 1) { s.position.set(cx, y, cz - o); s.rotation.y = Math.PI; }
      else if (side === 2) { s.position.set(cx + o, y, cz); s.rotation.y = Math.PI / 2; } else { s.position.set(cx - o, y, cz); s.rotation.y = -Math.PI / 2; }
      signs.push({ s, ph: Math.random() * 10 });
    }
    anim.push(t => signs.forEach(s => { s.s.material.opacity = Math.sin(t * 13 + s.ph) > 0.97 ? 0.4 : 1; }));

    // big animated screens facing the plaza
    const scrTex = canvasTex(256, 512, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff4f5e'); g.addColorStop(0.5, '#3d5cff'); g.addColorStop(1, '#ff4fd8'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(3,6,31,.85)'; x.font = '700 44px Michroma, Arial Black, sans-serif'; x.textAlign = 'center';
      ['HOLD', 'THE', 'PLAZA'].forEach((t, i) => x.fillText(t, w / 2, 120 + i * 60));
      x.beginPath(); x.arc(w / 2, 380, 50, 0, 7); x.fill(); x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(w / 2, 380, 16, 0, 7); x.fill();
      x.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < h; y += 4) x.fillRect(0, y, w, 1);
    }, { repeat: true });
    const scrMat = new THREE.MeshBasicMaterial({ map: scrTex });
    for (const [x, z, ry] of [[0, -37.7, 0], [0, 37.7, Math.PI], [37.7, 0, -Math.PI / 2], [-37.7, 0, Math.PI / 2]]) {
      const s = add(new THREE.Mesh(new THREE.PlaneGeometry(12, 24), scrMat)); s.position.set(x, 16, z); s.rotation.y = ry;
    }
    anim.push(t => { scrTex.offset.y = (t * 0.05) % 1; });

    // parked hover cars along the curbs (cover)
    const carBody = new THREE.MeshStandardMaterial({ color: 0x2a3070, metalness: 0.7, roughness: 0.3 });
    const carGlass = new THREE.MeshStandardMaterial({ color: 0x05061a, metalness: 0.9, roughness: 0.1 });
    const tail = new THREE.MeshBasicMaterial({ color: 0xff4f5e }), under = new THREE.MeshBasicMaterial({ color: 0x5ce1ff });
    for (let n = 0; n < 34; n++) {
      const a = Math.floor(Math.random() * 8) - 4, b = Math.floor(Math.random() * 7) - 3;
      const line = a * CELL + 30, along = b * CELL + rnd(-14, 14), side = Math.random() < 0.5 ? -1 : 1;
      const alongX = Math.random() < 0.5;
      const x = alongX ? along : line + side * 4.1, z = alongX ? line + side * 4.1 : along;
      if (Math.abs(x) < 25 && Math.abs(z) < 25) continue;
      const ry = (alongX ? Math.PI / 2 : 0) + (Math.random() < 0.5 ? Math.PI : 0);
      merge(new THREE.BoxGeometry(2.3, 0.8, 4.8).translate(0, 0.75, 0), carBody, x, 0, z, ry);
      merge(new THREE.BoxGeometry(2, 0.6, 2.4).translate(0, 1.45, -0.2), carGlass, x, 0, z, ry);
      merge(new THREE.BoxGeometry(2.2, 0.12, 0.05).translate(0, 0.9, -2.42), tail, x, 0, z, ry);
      merge(new THREE.PlaneGeometry(2, 4.4).rotateX(-Math.PI / 2).translate(0, 0.12, 0), under, x, 0, z, ry);
      alongX ? box(x, z, 4.8, 2.3, 1.75, { cover: true }) : box(x, z, 2.3, 4.8, 1.75, { cover: true });
    }
    // street barricades
    for (let n = 0; n < 16; n++) {
      const a = Math.floor(Math.random() * 8) - 4, b = Math.floor(Math.random() * 7) - 3, along = rnd(-15, 15), line = a * CELL + 30;
      if (Math.random() < 0.5) cover(line + rnd(-3, 3), b * CELL + along, 2.2, 4.5, 1.4); else cover(b * CELL + along, line + rnd(-3, 3), 4.5, 2.2, 1.4);
    }

    // monorail along x = -90 with a train
    const railX = -90;
    const beam = add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, SPAN), new THREE.MeshStandardMaterial({ color: 0x1a1f50, metalness: 0.6, roughness: 0.4 })));
    beam.position.set(railX, 16, 0);
    const beamGlow = add(new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, SPAN), new THREE.MeshBasicMaterial({ color: 0xff4fd8 }))); beamGlow.position.set(railX, 15.4, 0);
    for (let j = -HALF; j <= HALF; j++) {
      const z = j * CELL;
      merge(new THREE.CylinderGeometry(0.8, 1, 16, 10), propMat, railX, 8, z);
      box(railX, z, 1.8, 1.8, 16);
    }
    const winTex = canvasTex(256, 32, (x, w, h) => { x.fillStyle = '#d9e2ff'; x.fillRect(0, 0, w, h); x.fillStyle = '#0a0d2a'; for (let i = 0; i < w; i += 24) x.fillRect(i, 0, 6, h); x.fillStyle = '#ff4fd8'; x.fillRect(0, h - 4, w, 4); });
    const carMat = [new THREE.MeshStandardMaterial({ color: 0xc9d2ff, metalness: 0.5, roughness: 0.3, emissive: 0x111530 }), new THREE.MeshBasicMaterial({ map: winTex })];
    const train = add(new THREE.Group());
    for (let c = 0; c < 4; c++) {
      const g = new THREE.BoxGeometry(3, 3, 13); g.clearGroups(); g.addGroup(0, 12, 1); g.addGroup(12, 24, 0);
      const car = new THREE.Mesh(g, carMat); car.position.set(0, 0, c * 13.6); train.add(car);
    }
    train.position.set(railX, 18.2, -300);
    anim.push((t, dt) => { train.position.z += dt * 34; if (train.position.z > 300) train.position.z = -360; });

    // steam vents
    const VN = 160, vPos = new Float32Array(VN * 3), vents = [], vp = [];
    for (let n = 0; n < 8; n++) { const p = ints[Math.floor(Math.random() * ints.length)]; vents.push(new THREE.Vector3(p.x - 4, 0, p.y + rnd(10, 20))); }
    for (let i = 0; i < VN; i++) vp.push({ v: i % vents.length, t: Math.random() * 3 });
    const vGeo = new THREE.BufferGeometry(); vGeo.setAttribute('position', new THREE.BufferAttribute(vPos, 3));
    const puff = canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(200,210,255,.35)'); g.addColorStop(1, 'rgba(200,210,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
    const steam = add(new THREE.Points(vGeo, new THREE.PointsMaterial({ map: puff, size: 3.2, transparent: true, depthWrite: false })));
    steam.frustumCulled = false;
    const grate = new THREE.MeshBasicMaterial({ color: 0xff9a4a });
    vents.forEach(v => { const g = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), grate)); g.rotation.x = -Math.PI / 2; g.position.copy(v).setY(0.03); });
    anim.push((t, dt) => {
      vp.forEach((p, i) => { p.t += dt; if (p.t > 3) p.t = 0; const v = vents[p.v]; vPos[i * 3] = v.x + Math.sin(p.t * 2 + i) * p.t * 0.4; vPos[i * 3 + 1] = p.t * 2.2; vPos[i * 3 + 2] = v.z + Math.cos(p.t + i) * p.t * 0.3; });
      vGeo.attributes.position.needsUpdate = true;
    });

    // sky traffic
    const carGeo = new THREE.BoxGeometry(1.6, 0.6, 3.6);
    for (let i = 0; i < 26; i++) {
      const m = add(new THREE.Mesh(carGeo, new THREE.MeshBasicMaterial({ color: [0xff4f5e, 0xffd23f, 0x9fe9ff][i % 3] })));
      const alongX = i % 2 === 0, lane = (Math.floor(Math.random() * 8) - 4) * CELL + 30, h = 70 + (i % 5) * 8, v = (Math.random() < 0.5 ? -1 : 1) * rnd(25, 50);
      m.position.set(alongX ? rnd(-250, 250) : lane, h, alongX ? lane : rnd(-250, 250)); if (alongX) m.rotation.y = Math.PI / 2;
      anim.push((t, dt) => { const k = alongX ? 'x' : 'z'; m.position[k] += v * dt; if (Math.abs(m.position[k]) > 300) m.position[k] = -Math.sign(v) * 300; });
    }
  }

  // ---------- Dockyard ----------
  function buildDock() {
    const ribTex = canvasTex(128, 64, (x, w, h) => {
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 8) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(i, 0, 3, h); x.fillStyle = 'rgba(255,255,255,.2)'; x.fillRect(i + 4, 0, 2, h); }
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 0, w, 4); x.fillRect(0, h - 4, w, 4);
      x.fillStyle = 'rgba(255,255,255,.75)'; x.font = '700 10px monospace'; x.fillText('NLSU 004' + Math.floor(Math.random() * 900 + 100), 8, 20);
    }, { repeat: true });
    const conts = [];
    const palette = ['#c8463a', '#e0a23a', '#2f5fa8', '#3c8a5a', '#8a3c6a', '#b0b4c0', '#d4642a'];
    for (let i = -HALF; i <= HALF; i++) for (let j = -HALF; j <= HALF; j++) {
      if (i === 0 && j === 0) continue;
      const cx = i * CELL, cz = j * CELL;
      const alongX = (i + j) % 2 === 0;
      // four rows of three containers, with an aisle through the middle
      for (const rowOff of [-15.5, -11, 11, 15.5]) for (let c = -1; c <= 1; c++) {
        if (Math.random() < 0.12) continue; // gaps make side alleys
        const stack = 1 + Math.floor(Math.random() * 3);
        const along = c * 13.6, x = alongX ? cx + along : cx + rowOff, z = alongX ? cz + rowOff : cz + along;
        for (let s = 0; s < stack; s++) conts.push({ x, z, y: 1.3 + s * 2.6, alongX, color: palette[Math.floor(Math.random() * palette.length)], rot: (Math.random() - 0.5) * (s ? 0.06 : 0) });
        alongX ? box(x, z, 12.2, 2.6, stack * 2.6) : box(x, z, 2.6, 12.2, stack * 2.6);
      }
    }
    const cm = add(new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 2.6, 2.6), new THREE.MeshStandardMaterial({ map: ribTex, roughness: 0.6, metalness: 0.4 }), conts.length));
    conts.forEach((c, i) => {
      q.setFromEuler(new THREE.Euler(0, (c.alongX ? 0 : Math.PI / 2) + c.rot, 0)); m4.compose(v3.set(c.x, c.y, c.z), q, sc.set(1, 1, 1));
      cm.setMatrixAt(i, m4); cm.setColorAt(i, col.set(c.color));
    });
    cm.instanceColor.needsUpdate = true;

    // gantry cranes spanning a few blocks
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xe0a23a, metalness: 0.5, roughness: 0.5 });
    const cableMat = new THREE.LineBasicMaterial({ color: 0x222222 });
    for (const [i, j] of [[-2, -1], [1, 2], [2, -2], [-1, 2]]) {
      const cx = i * CELL, cz = j * CELL, H = 34;
      for (const [lx, lz] of [[-21, -21], [21, -21], [-21, 21], [21, 21]]) {
        merge(new THREE.BoxGeometry(1.6, H, 1.6), craneMat, cx + lx, H / 2, cz + lz);
        box(cx + lx, cz + lz, 1.6, 1.6, H);
      }
      for (const lz of [-21, 21]) merge(new THREE.BoxGeometry(46, 2, 2), craneMat, cx, H, cz + lz);
      const trolley = add(new THREE.Mesh(new THREE.BoxGeometry(4, 1.5, 44), craneMat)); trolley.position.set(cx, H + 1.5, cz);
      const hang = add(new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.6, 2.6), new THREE.MeshStandardMaterial({ color: palette[(i + j + 7) % palette.length], map: ribTex, roughness: 0.6 })));
      const cable = add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), cableMat));
      const lamp = add(new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4f5e }))); lamp.position.set(cx, H + 2.6, cz);
      const ph = Math.random() * 6;
      anim.push(t => {
        const x = cx + Math.sin(t * 0.15 + ph) * 16, y = 22 + Math.sin(t * 0.3 + ph) * 4;
        trolley.position.x = x; hang.position.set(x, y, cz);
        const a = cable.geometry.attributes.position; a.setXYZ(0, x, H, cz); a.setXYZ(1, x, y + 1.3, cz); a.needsUpdate = true;
        lamp.visible = Math.sin(t * 2 + ph) > 0;
      });
    }
    // crates + forklift-ish cover in the plaza ring
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9 });
    for (let n = 0; n < 14; n++) {
      const a = (n / 14) * Math.PI * 2, r = rnd(20, 27), s = rnd(1.2, 2);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      merge(new THREE.BoxGeometry(s, s, s), crateMat, x, s / 2, z, a);
      box(x, z, s, s, s, { cover: true });
    }
    // quay edge, water, a moored ship
    const water = add(new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ color: 0x0a0a1e, metalness: 0.8, roughness: 0.25 })));
    water.rotation.x = -Math.PI / 2; water.position.y = -3;
    const quay = new THREE.MeshStandardMaterial({ color: 0x2a2630, roughness: 0.9 });
    const E = SPAN / 2;
    for (const [x, z, w, d] of [[0, -E, SPAN, 2], [0, E, SPAN, 2], [-E, 0, 2, SPAN], [E, 0, 2, SPAN]]) { const q2 = add(new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), quay)); q2.position.set(x, -1.5, z); }
    const bolMat = new THREE.MeshStandardMaterial({ color: 0xe0a23a });
    for (let i = -E + 10; i < E; i += 20) for (const [x, z] of [[i, -BOUND + 1], [i, BOUND - 1], [-BOUND + 1, i], [BOUND - 1, i]]) merge(new THREE.CylinderGeometry(0.4, 0.5, 0.8, 8), bolMat, x, 0.4, z);
    const ship = add(new THREE.Group()); ship.position.set(0, -3, -E - 40);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(260, 18, 36), new THREE.MeshStandardMaterial({ color: 0x3a1418, roughness: 0.7 })); hull.position.y = 9; ship.add(hull);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(40, 22, 30), new THREE.MeshStandardMaterial({ color: 0xd8d8e0, roughness: 0.6, emissive: 0x111111 })); deck.position.set(100, 29, 0); ship.add(deck);
    const palMats = palette.map(c => new THREE.MeshStandardMaterial({ color: c, map: ribTex, roughness: 0.6 }));
    for (let n = 0; n < 40; n++) merge(new THREE.BoxGeometry(12, 2.6, 2.6), palMats[n % palette.length], -110 + (n % 14) * 13, 16.3 + Math.floor(n / 14) * 2.6, -E - 40 + (n % 3 - 1) * 8);
    const shipLights = new THREE.Mesh(new THREE.BoxGeometry(40.2, 0.4, 30.2), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); shipLights.position.set(100, 34, 0); ship.add(shipLights);
    // far shore lights
    const shore = canvasTex(1024, 64, (x, w, h) => { x.clearRect(0, 0, w, h); for (let i = 0; i < 500; i++) { x.fillStyle = ['#ffa040', '#ffd9a0', '#ff4f5e'][i % 3]; x.globalAlpha = Math.random(); x.fillRect(Math.random() * w, h * 0.4 + Math.random() * h * 0.5, 2, 2); } }, { repeat: true });
    shore.repeat.set(4, 1);
    const ring = add(new THREE.Mesh(new THREE.CylinderGeometry(800, 800, 40, 48, 1, true), new THREE.MeshBasicMaterial({ map: shore, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false })));
    ring.position.y = 5;
  }

  flush();
  return {
    group, boxes, ints,
    fog: dock ? new THREE.FogExp2(0x2a1a20, 0.009) : new THREE.FogExp2(0x0b1250, 0.0085),
    hemi: dock ? [0xffb070, 0x201018, 1.0] : [0x7c90ff, 0x2a1440, 1.15],
    animate(t, dt) { for (const f of anim) f(t, dt); },
  };
}
