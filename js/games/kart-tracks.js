// Track + scenery builder for Neon Drift GP. Each track is a closed 3D spline with its own
// elevation profile and theme. buildTrack() returns everything the race logic needs.
import * as THREE from 'three';
import { canvasTex, skyDome } from './common.js';

export const N = 1400, W = 26, CURB = 1.8, WALL = W / 2 + 7;

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const TRACKS = {
  chroma: {
    name: 'Chroma Circuit',
    blurb: 'Night-city circuit. A crest jump after turn 3, a hex tunnel on the back straight, grandstands at the line.',
    // [x, z, height]
    cp: [[0, -170, 0], [110, -178, 0], [196, -120, 2], [208, -55, 9], [205, -20, 12], [180, 8, 1], [140, 30, 0], [95, 95, 0], [150, 160, 0], [80, 225, 3], [-40, 215, 3], [-110, 140, 0], [-190, 120, 0], [-225, 20, 0], [-175, -90, 0], [-90, -150, 0]]
      .map(([x, z, y]) => V(x * 1.35, y, z * 1.35)),
    pads: [[0.08, -6], [0.36, 6], [0.5, 0], [0.7, -6], [0.9, 5]],
    cores: [0.27, 0.58, 0.82],
    arches: [0.15, 0.44, 0.88],
    tunnel: [0.62, 0.73],
    theme: 'night',
  },
  skyline: {
    name: 'Skyline Loop',
    blurb: 'Figure-eight over the bay at dusk. Long sweepers, and you cross over yourself on the high bridge.',
    cp: Array.from({ length: 28 }, (_, j) => {
      const t = Math.PI / 2 + (j / 28) * Math.PI * 2;
      const x = 300 * Math.sin(t) + 26 * Math.sin(3 * t);
      const z = 330 * Math.sin(t) * Math.cos(t);
      return V(x, 11 + 7.5 * Math.cos(t), z);
    }),
    pads: [[0.12, 0], [0.37, -5], [0.62, 5], [0.87, 0]],
    cores: [0.2, 0.45, 0.7, 0.95],
    arches: [0.04, 0.29, 0.54, 0.79],
    theme: 'dusk',
  },
};

export function buildTrack(id) {
  const def = TRACKS[id];
  const group = new THREE.Group();
  const anim = []; // per-frame callbacks (t, dt)
  const curve = new THREE.CatmullRomCurve3(def.cp, true, 'centripetal');
  const P = curve.getSpacedPoints(N).slice(0, N);
  const T = [], S = [];
  for (let i = 0; i < N; i++) {
    const t = P[(i + 1) % N].clone().sub(P[(i - 1 + N) % N]).normalize();
    T.push(t);
    const f = Math.hypot(t.x, t.z) || 1;
    S.push(V(-t.z / f, 0, t.x / f));
  }
  const SEG = curve.getLength() / N;
  const at = f => ((Math.round(f * N) % N) + N) % N;
  const heading = i => Math.atan2(T[i].x, T[i].z);
  // orientation that lays a plane flat on the road at sample i (local X = lateral, Y = forward)
  const roadQuat = i => { const up = new THREE.Vector3().crossVectors(S[i], T[i]).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(S[i], T[i], up)); };
  // distance from (x,z) to the track centreline, optionally ignoring samples near index `skip`
  const distToTrack = (x, z, skip = -1) => {
    let m = 1e9;
    for (let i = 0; i < N; i += 5) {
      if (skip >= 0) { let d = Math.abs(i - skip); d = Math.min(d, N - d); if (d < 90) continue; }
      const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < m) m = d;
    }
    return Math.sqrt(m);
  };

  // ---------- geometry helpers ----------
  function ribbon(off0, off1, yOff, vScale, color, bottom = false) {
    const pos = [], uv = [], col = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N, p = P[k], s = S[k];
      pos.push(p.x + s.x * off0, p.y + yOff, p.z + s.z * off0, p.x + s.x * off1, p.y + yOff, p.z + s.z * off1);
      const v = i * SEG / vScale; uv.push(0, v, 1, v);
      if (color) { const c = color(k); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
      if (i < N) { const a = i * 2; bottom ? idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  // vertical strip at lateral offset `off`, from p.y+y0 to p.y+y1 (y0 may be absolute ground with abs=true)
  function strip(off, y0, y1, absBottom = false, from = 0, to = N) {
    const pos = [], uv = [], idx = [];
    let n = 0;
    for (let i = from; i <= to; i++) {
      const k = i % N, p = P[k], s = S[k];
      const x = p.x + s.x * off, z = p.z + s.z * off;
      pos.push(x, absBottom ? y0 : p.y + y0, z, x, p.y + y1, z); const v = i * SEG / 6; uv.push(v, 0, v, 1);
      if (i < to) { const a = n * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      n++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  const add = (...o) => { group.add(...o); return o[0]; };

  // ---------- theme ----------
  const night = def.theme === 'night';
  const fogCol = night ? 0x140a3a : 0x3b1d55;
  const sky = night ? skyDome('#02041a', '#0b1a7a', '#ff4f5e') : skyDome('#120a35', '#5a2a8a', '#ff9a4a');
  add(sky);

  // ---------- road surface ----------
  const roadTex = canvasTex(256, 512, (x, w, h) => {
    x.fillStyle = '#14173a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${150 + Math.random() * 100},${160 + Math.random() * 90},255,${Math.random() * 0.07})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    // tyre marks
    x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 10;
    for (let i = 0; i < 4; i++) { const cx = 60 + Math.random() * 136; x.beginPath(); x.moveTo(cx, 0); x.bezierCurveTo(cx + 30, h * 0.3, cx - 30, h * 0.6, cx + 10, h); x.stroke(); }
    x.fillStyle = '#e8ecff'; x.fillRect(8, 0, 6, h); x.fillRect(w - 14, 0, 6, h);
    x.fillStyle = 'rgba(232,236,255,.5)'; for (let y = 0; y < h; y += 128) { x.fillRect(w / 3 - 2, y, 4, 64); x.fillRect(2 * w / 3 - 2, y, 4, 64); }
  }, { repeat: true });
  add(new THREE.Mesh(ribbon(-W / 2, W / 2, 0.03, 26), new THREE.MeshStandardMaterial({ map: roadTex, color: 0x8088b8, roughness: 0.6, metalness: 0.15 })));
  const cA = new THREE.Color('#ff4f5e'), cB = new THREE.Color('#e8ecff');
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x220010, emissiveIntensity: 0.4 });
  const curbCol = k => (Math.floor(k / 6) % 2 ? cA : cB);
  add(new THREE.Mesh(ribbon(-W / 2 - CURB, -W / 2, 0.05, 1, curbCol), curbMat), new THREE.Mesh(ribbon(W / 2, W / 2 + CURB, 0.05, 1, curbCol), curbMat));
  // run-off apron between curb and wall (slows you down)
  const apronTex = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#0a0e36'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(92,120,255,.35)'; for (let i = 0; i < w; i += 8) for (let j = 0; j < h; j += 8) x.fillRect(i + 3, j + 3, 2, 2); }, { repeat: true });
  const apronMat = new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.9 });
  add(new THREE.Mesh(ribbon(-WALL, -W / 2 - CURB, 0.02, 8), apronMat), new THREE.Mesh(ribbon(W / 2 + CURB, WALL, 0.02, 8), apronMat));

  // walls
  const wallTex = canvasTex(256, 64, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,210,63,.95)'); g.addColorStop(0.12, 'rgba(255,210,63,.15)'); g.addColorStop(1, 'rgba(61,92,255,.35)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,210,63,.55)'; for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, h); x.lineTo(i + 14, h * 0.4); x.lineTo(i + 22, h * 0.4); x.lineTo(i + 8, h); x.fill(); }
  }, { repeat: true });
  const wallMat = new THREE.MeshBasicMaterial({ map: wallTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  add(new THREE.Mesh(strip(-WALL, 0, 1.4), wallMat), new THREE.Mesh(strip(WALL, 0, 1.4), wallMat));
  // structure under the road
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x0a0f3a, metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide });
  if (night) {
    add(new THREE.Mesh(strip(-WALL, -0.02, 0, true), skirtMat), new THREE.Mesh(strip(WALL, -0.02, 0, true), skirtMat));
  } else {
    add(new THREE.Mesh(strip(-WALL, -1.8, 0), skirtMat), new THREE.Mesh(strip(WALL, -1.8, 0), skirtMat));
    add(new THREE.Mesh(ribbon(-WALL, WALL, -1.8, 20, null, true), skirtMat));
    // glow line along the deck edge
    const edge = new THREE.MeshBasicMaterial({ color: 0xff9a4a });
    add(new THREE.Mesh(strip(-WALL - 0.05, -1.1, -0.9), edge), new THREE.Mesh(strip(WALL + 0.05, -1.1, -0.9), edge));
  }

  // ---------- start line + gantry ----------
  const checker = canvasTex(256, 32, (x, w) => { for (let i = 0; i < w / 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#03061f' : '#e8ecff'; x.fillRect(i * 16, j * 16, 16, 16); } });
  const line = add(new THREE.Mesh(new THREE.PlaneGeometry(W, 3), new THREE.MeshBasicMaterial({ map: checker })));
  line.quaternion.copy(roadQuat(0)); line.position.copy(P[0]); line.position.y += 0.07;
  const gantry = add(new THREE.Group());
  gantry.position.copy(P[4]); gantry.rotation.y = heading(4);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x14172a, metalness: 0.7, roughness: 0.4 });
  for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(1, 12, 1), frameMat); post.position.set(sx * (W / 2 + 3), 6, 0); gantry.add(post); }
  const signTex = canvasTex(1024, 96, (x, w, h) => { x.fillStyle = '#03061f'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd23f'; x.font = '700 50px Michroma, Arial Black, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(`NEON DRIFT GP · ${def.name.toUpperCase()}`, w / 2, h / 2 + 2); });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(W + 8, 2.6, 0.8), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.y = 11.5; gantry.add(sign);
  const lights = [];
  for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), new THREE.MeshBasicMaterial({ color: 0x220a10 })); l.position.set((i - 1) * 2.2, 8.8, -0.5); gantry.add(l); lights.push(l); }

  // ---------- boost pads ----------
  const padTex = canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = 'rgba(255,210,63,.18)'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd23f';
    for (let y = 0; y < h; y += 64) { x.beginPath(); x.moveTo(10, y + 50); x.lineTo(w / 2, y + 10); x.lineTo(w - 10, y + 50); x.lineTo(w - 10, y + 62); x.lineTo(w / 2, y + 24); x.lineTo(10, y + 62); x.fill(); }
  }, { repeat: true });
  const padMat = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const pads = def.pads.map(([f, lat]) => {
    const i = at(f);
    const m = add(new THREE.Mesh(new THREE.PlaneGeometry(6, 9), padMat));
    m.quaternion.copy(roadQuat(i)); m.position.copy(P[i]).addScaledVector(S[i], lat); m.position.y += 0.09;
    return { i, lat };
  });
  anim.push(t => { padTex.offset.y = -t * 1.5; });

  // ---------- item cores ----------
  const coreGeo = new THREE.IcosahedronGeometry(1.1, 0);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, wireframe: true });
  const coreIn = new THREE.MeshBasicMaterial({ color: 0xff4f5e, transparent: true, opacity: 0.55 });
  const innGeo = new THREE.OctahedronGeometry(0.55);
  const cores = [];
  for (const f of def.cores) for (const lat of [-8.5, -3, 3, 8.5]) {
    const i = at(f);
    const g = add(new THREE.Group()); g.add(new THREE.Mesh(coreGeo, coreMat), new THREE.Mesh(innGeo, coreIn));
    g.position.copy(P[i]).addScaledVector(S[i], lat); g.position.y += 1.4;
    cores.push({ g, i, lat, down: 0 });
  }

  // ---------- arches ----------
  const archMat = new THREE.MeshBasicMaterial({ color: night ? 0x5ce1ff : 0xff9a4a });
  for (const f of def.arches) {
    const i = at(f);
    const a = add(new THREE.Mesh(new THREE.TorusGeometry(W / 2 + 4, 0.35, 8, 48, Math.PI), archMat));
    a.position.copy(P[i]); a.rotation.y = heading(i) + Math.PI / 2;
  }

  // ---------- billboards ----------
  const ads = ['NULLSPACE', 'KX-7 COMET', 'DRIFT = BOOST', 'SEASON 04', 'PULSE ENERGY', 'GRIDLOCK · LIVE', 'SKYLINE FM', 'ZERO-G PIT'];
  const adCols = ['#ffd23f', '#ff4f5e', '#5ce1ff', '#5dffb0'];
  const postMat = new THREE.MeshStandardMaterial({ color: 0x14172a, metalness: 0.6, roughness: 0.5 });
  for (let n = 0; n < 9; n++) {
    const i = at(0.03 + n / 9.3), side = n % 2 ? 1 : -1;
    const base = P[i].clone().addScaledVector(S[i], side * (WALL + 6));
    if (distToTrack(base.x, base.z, i) < WALL + 8) continue;
    const col = adCols[n % 4];
    const tex = canvasTex(512, 192, (x, w, h) => {
      x.fillStyle = '#03061f'; x.fillRect(0, 0, w, h);
      x.fillStyle = col; x.fillRect(0, 0, w, 10); x.fillRect(0, h - 10, w, 10);
      x.font = '700 58px Michroma, Arial Black, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ads[n % ads.length], w / 2, h / 2);
    });
    const bb = add(new THREE.Group());
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(18, 6.75), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    panel.position.y = 9; bb.add(panel);
    for (const sx of [-6, 6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.5), postMat); p.position.set(sx, 3.5, -0.3); bb.add(p); }
    bb.position.set(base.x, night ? 0 : P[i].y - 1.8, base.z);
    const dir = S[i].clone().multiplyScalar(-side);
    bb.rotation.y = Math.atan2(dir.x, dir.z) + (side > 0 ? -0.35 : 0.35);
    if (!night) { const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, P[i].y + 6, 8), postMat); pil.position.y = -(P[i].y + 6) / 2 + 0.2; bb.add(pil); }
  }

  if (night) buildNight(); else buildDusk();

  function buildNight() {
    // ground
    const gridTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#060a33'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(92,120,255,.45)'; x.lineWidth = 2; x.strokeRect(0, 0, w, h); }, { repeat: true });
    gridTex.repeat.set(140, 140);
    const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: gridTex, roughness: 0.9 })));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.04;
    // towers
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x070b30, metalness: 0.6, roughness: 0.5 });
    const winTex = canvasTex(64, 128, (x, w, h) => { x.fillStyle = '#070b30'; x.fillRect(0, 0, w, h); for (let r = 0; r < 16; r++) for (let c = 0; c < 4; c++) { if (Math.random() < 0.35) { x.fillStyle = ['#ffd9a0', '#9fe9ff', '#ff8fa0'][Math.floor(Math.random() * 3)]; x.fillRect(c * 16 + 4, r * 8 + 2, 8, 4); } } }, { repeat: true });
    const litMat = new THREE.MeshStandardMaterial({ color: 0x6670a0, map: winTex, emissiveMap: winTex, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.7 });
    const edgeCols = [0xffd23f, 0xff4f5e, 0x3d5cff, 0x5ce1ff];
    for (let i = 0, made = 0; i < 500 && made < 80; i++) {
      const x = (Math.random() - 0.5) * 1000, z = (Math.random() - 0.5) * 1000;
      if (distToTrack(x, z) < WALL + 16) continue;
      const w = 8 + Math.random() * 18, h = 20 + Math.random() * 120, d = 8 + Math.random() * 18;
      const g = new THREE.BoxGeometry(w, h, d);
      const lit = made % 3 === 0;
      if (lit) { const uv = g.attributes.uv; for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * w / 8, uv.getY(v) * h / 16); }
      const m = add(new THREE.Mesh(g, lit ? litMat : towerMat)); m.position.set(x, h / 2, z);
      const e = add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: edgeCols[made % 4] })));
      e.position.copy(m.position);
      if (h > 90) { const b = add(new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4f5e }))); b.position.set(x, h + 1.5, z); anim.push(t => { b.visible = Math.sin(t * 3 + x) > 0; }); }
      made++;
    }
    // tunnel of hexagon frames
    const [t0, t1] = def.tunnel.map(at);
    const hexA = new THREE.MeshBasicMaterial({ color: 0xffd23f }), hexB = new THREE.MeshBasicMaterial({ color: 0x3d5cff });
    const hexGeo = new THREE.TorusGeometry(WALL + 2, 0.5, 4, 6);
    const rings = [];
    for (let i = t0, n = 0; i <= t1; i += 7, n++) {
      const r = add(new THREE.Mesh(hexGeo, n % 3 ? hexB : hexA)); r.position.copy(P[i]); r.rotation.y = heading(i);
      rings.push(r);
    }
    anim.push(t => { const k = Math.floor(t * 12) % rings.length; rings.forEach((r, i) => { r.scale.setScalar(i === k ? 1.03 : 1); }); });
    const roofTex = canvasTex(64, 256, (x, w, h) => { x.fillStyle = '#060a2c'; x.fillRect(0, 0, w, h); x.fillStyle = '#9fe9ff'; for (let y = 0; y < h; y += 32) x.fillRect(8, y, w - 16, 6); }, { repeat: true });
    const roof = new THREE.MeshBasicMaterial({ map: roofTex, side: THREE.DoubleSide });
    const rg = new THREE.Mesh(stripRoof(t0, t1, 17.5), roof); add(rg);
    // grandstands with a crowd by the start line
    const crowdGeo = new THREE.BoxGeometry(0.6, 1.1, 0.5);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const crowdN = 2 * 4 * 70;
    const crowd = add(new THREE.InstancedMesh(crowdGeo, crowdMat, crowdN));
    const base = []; const m4 = new THREE.Matrix4(); const cc = new THREE.Color();
    const standMat = new THREE.MeshStandardMaterial({ color: 0x10164a, metalness: 0.4, roughness: 0.6 });
    let ci = 0;
    for (const side of [-1, 1]) {
      const c = N - 60;
      const g = add(new THREE.Group());
      g.position.copy(P[c]).addScaledVector(S[c], side * (WALL + 4)); g.position.y = 0; g.rotation.y = heading(c);
      const out = -side; // local +X is -S, so outward (side * S) is local -side
      for (let tier = 0; tier < 4; tier++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(4, 1.6 * (tier + 1), 80), standMat);
        b.position.set(out * (2 + tier * 4), 0.8 * (tier + 1), 0); g.add(b);
        for (let s = 0; s < 70; s++) {
          const lp = new THREE.Vector3(out * (2 + tier * 4) + (Math.random() - 0.5) * 2.5, 1.6 * (tier + 1) + 0.55, -38 + s * 1.1 + Math.random() * 0.3);
          g.updateMatrixWorld(); lp.applyMatrix4(g.matrixWorld);
          base.push(lp); m4.makeTranslation(lp.x, lp.y, lp.z); crowd.setMatrixAt(ci, m4);
          crowd.setColorAt(ci, cc.set(['#ffd23f', '#ff4f5e', '#e8ecff', '#5dffb0', '#7c95ff'][Math.floor(Math.random() * 5)])); ci++;
        }
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 82), standMat); canopy.position.set(out * 8, 10, 0); canopy.rotation.z = out * 0.12; g.add(canopy);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 82), new THREE.MeshBasicMaterial({ color: 0xffd23f })); glow.position.set(out * 0.5, 9.4, 0); g.add(glow);
    }
    crowd.instanceColor.needsUpdate = true;
    anim.push((t, dt, hype) => {
      for (let i = 0; i < crowdN; i++) {
        const b = base[i]; const j = Math.max(0, Math.sin(t * (6 + (i % 5)) + i)) * (0.15 + hype * 0.5);
        m4.makeTranslation(b.x, b.y + j, b.z); crowd.setMatrixAt(i, m4);
      }
      crowd.instanceMatrix.needsUpdate = true;
    });
    // neon trees along the run-off
    const trunk = new THREE.CylinderGeometry(0.25, 0.35, 5, 6), top = new THREE.IcosahedronGeometry(2, 0);
    const trees = [];
    for (let n = 0; n < 160 && trees.length < 60; n++) {
      const i = Math.floor(Math.random() * N), side = Math.random() < 0.5 ? -1 : 1;
      const p = P[i].clone().addScaledVector(S[i], side * (WALL + 3 + Math.random() * 10));
      if (distToTrack(p.x, p.z) < WALL + 2) continue;
      trees.push(p.setY(0));
    }
    const tr = add(new THREE.InstancedMesh(trunk, postMat, trees.length));
    const tp = add(new THREE.InstancedMesh(top, new THREE.MeshBasicMaterial({ color: 0xffffff }), trees.length));
    trees.forEach((p, i) => {
      m4.makeTranslation(p.x, 2.5, p.z); tr.setMatrixAt(i, m4);
      m4.makeRotationY(i).setPosition(p.x, 6, p.z); tp.setMatrixAt(i, m4);
      tp.setColorAt(i, cc.set(['#ff4fd8', '#5ce1ff', '#ffd23f'][i % 3]));
    });
    tp.instanceColor.needsUpdate = true;
    // distant mountains
    const mtnTex = canvasTex(1024, 128, (x, w, h) => {
      x.clearRect(0, 0, w, h); const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2a0f4a'); g.addColorStop(1, '#0b0a2a'); x.fillStyle = g;
      x.beginPath(); x.moveTo(0, h); let y = h * 0.6; for (let i = 0; i <= w; i += 16) { y = Math.max(h * 0.15, Math.min(h * 0.9, y + (Math.random() - 0.5) * 30)); x.lineTo(i, y); } x.lineTo(w, h); x.fill();
      x.strokeStyle = '#ff4f5e'; x.globalAlpha = 0.5; x.lineWidth = 2; x.stroke();
    }, { repeat: true });
    mtnTex.repeat.set(3, 1);
    const mtn = add(new THREE.Mesh(new THREE.CylinderGeometry(780, 780, 140, 64, 1, true), new THREE.MeshBasicMaterial({ map: mtnTex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false })));
    mtn.position.y = 50; mtn.renderOrder = -0.5;
  }

  function stripRoof(i0, i1, h) {
    const pos = [], uv = [], idx = [];
    let n = 0;
    for (let i = i0; i <= i1; i++) {
      const p = P[i], s = S[i];
      pos.push(p.x - s.x * 11, p.y + h, p.z - s.z * 11, p.x + s.x * 11, p.y + h, p.z + s.z * 11);
      uv.push(0, i * SEG / 8, 1, i * SEG / 8);
      if (i < i1) { const a = n * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      n++;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  }

  function buildDusk() {
    // the bay
    const water = add(new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 1, 1), new THREE.ShaderMaterial({
      fog: false,
      uniforms: { uT: { value: 0 }, uFog: { value: new THREE.Color(fogCol) }, uSun: { value: new THREE.Color('#ff9a4a') } },
      vertexShader: 'varying vec3 wp; void main(){ vec4 w = modelMatrix * vec4(position,1.); wp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uT; uniform vec3 uFog, uSun; varying vec3 wp;
        float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
        void main(){
          vec3 deep = vec3(.03,.03,.14), mid = vec3(.12,.06,.3);
          float w = sin(wp.x*.08 + uT*1.3) * sin(wp.z*.06 - uT) + sin((wp.x+wp.z)*.15 + uT*2.);
          vec3 c = mix(deep, mid, .5 + .25*w);
          // sun glitter path toward -z
          float path = exp(-abs(wp.x)*.004) * smoothstep(200., -1200., wp.z);
          float g = step(.86, h(floor(wp.xz*.5) + floor(uT*4.))) * path;
          c += uSun * (path*.35 + g*.9);
          float d = length(wp.xz - cameraPosition.xz);
          c = mix(c, uFog, smoothstep(250., 1300., d));
          gl_FragColor = vec4(c, 1.);
        }`,
    })));
    water.rotation.x = -Math.PI / 2; water.position.y = -6;
    anim.push(t => { water.material.uniforms.uT.value = t; });
    // pillars under the deck
    const pilMat = new THREE.MeshStandardMaterial({ color: 0x1a1240, metalness: 0.5, roughness: 0.6 });
    for (let i = 0; i < N; i += 28) {
      if (distToTrack(P[i].x, P[i].z, i) < WALL + 6) continue; // don't drop a pillar onto the lower road
      const h = P[i].y + 6 - 1.8;
      const pil = add(new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2, h, 10), pilMat));
      pil.position.set(P[i].x, -6 + h / 2, P[i].z);
      const ring = add(new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.15, 6, 20), new THREE.MeshBasicMaterial({ color: 0xff9a4a })));
      ring.rotation.x = Math.PI / 2; ring.position.set(P[i].x, -5.4, P[i].z);
    }
    // suspension towers + cables at the crossing (high pass is index 0 region shifted: find highest sample)
    let hi = 0; for (let i = 0; i < N; i++) if (P[i].y > P[hi].y) hi = i;
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x241650, metalness: 0.6, roughness: 0.4 });
    const cableMat = new THREE.LineBasicMaterial({ color: 0xffd23f });
    for (const o of [-70, 70]) {
      const i = (hi + o + N) % N;
      for (const side of [-1, 1]) {
        const base = P[i].clone().addScaledVector(S[i], side * (WALL + 2));
        const tw = add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 60, 2.2), towerMat)); tw.position.set(base.x, -6 + 30, base.z);
        const tip = add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4f5e }))); tip.position.set(base.x, 55, base.z);
        anim.push(t => { tip.visible = Math.sin(t * 2.5 + o) > -0.2; });
        const pts = [];
        for (let k = -40; k <= 40; k += 8) { const j = (i + k + N) % N; const p = P[j].clone().addScaledVector(S[j], side * (WALL + 0.5)); pts.push(new THREE.Vector3(base.x, 53, base.z), p.setY(P[j].y + 1.4)); }
        add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
      }
    }
    // synthwave sun
    const sunTex = canvasTex(256, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffe58a'); g.addColorStop(0.55, '#ff9a4a'); g.addColorStop(1, '#ff4f5e');
      x.fillStyle = g; x.beginPath(); x.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); x.fill();
      x.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 7; i++) { const y = h * 0.55 + i * 15; x.fillRect(0, y, w, 3 + i * 1.3); }
    });
    const sun = add(new THREE.Mesh(new THREE.PlaneGeometry(420, 420), new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, fog: false, depthWrite: false })));
    sun.position.set(0, 90, -1400); sun.renderOrder = -0.8;
    // skyline ring
    const cityTex = canvasTex(2048, 256, (x, w, h) => {
      x.clearRect(0, 0, w, h);
      let px = 0;
      while (px < w) {
        const bw = 20 + Math.random() * 60, bh = 40 + Math.random() * (h - 60);
        x.fillStyle = '#140a30'; x.fillRect(px, h - bh, bw, bh);
        x.fillStyle = 'rgba(255,200,140,.7)';
        for (let yy = h - bh + 6; yy < h - 4; yy += 8) for (let xx = px + 4; xx < px + bw - 4; xx += 7) if (Math.random() < 0.25) x.fillRect(xx, yy, 3, 3);
        if (Math.random() < 0.2) { x.fillStyle = '#ff4f5e'; x.fillRect(px + bw / 2 - 1, h - bh - 14, 2, 14); }
        px += bw + Math.random() * 6;
      }
    }, { repeat: true });
    cityTex.repeat.set(3, 1);
    const city = add(new THREE.Mesh(new THREE.CylinderGeometry(1150, 1150, 200, 64, 1, true), new THREE.MeshBasicMaterial({ map: cityTex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false })));
    city.position.y = 90; city.renderOrder = -0.6;
    // buoys
    for (let n = 0; n < 40; n++) {
      const x = (Math.random() - 0.5) * 900, z = (Math.random() - 0.5) * 900;
      if (distToTrack(x, z) < WALL + 6) continue;
      const b = add(new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: n % 2 ? 0xff4f5e : 0x5dffb0 })));
      b.position.set(x, -5.6, z); const ph = Math.random() * 6;
      anim.push(t => { b.position.y = -5.6 + Math.sin(t * 1.5 + ph) * 0.25; b.visible = Math.sin(t * 2 + ph) > -0.4; });
    }
  }

  return {
    def, group, P, T, S, SEG, pads, cores, lights, fogCol,
    animate(t, dt, hype = 0) { for (const f of anim) f(t, dt, hype); },
    dispose() {
      group.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        ms.forEach(m => { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); });
      });
    },
  };
}
