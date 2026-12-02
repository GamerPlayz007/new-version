import * as THREE from 'three';

// KX-7 "Comet" kart, built from primitives. Faces +Z, origin at ground level.
export function buildKart(color = '#ffd23f', opts = {}) {
  const g = new THREE.Group();
  const livery = new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.28 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x14172a, metalness: 0.6, roughness: 0.5 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0b0b10, metalness: 0.1, roughness: 0.85 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: opts.glow || 0x5ce1ff, emissiveIntensity: 2.2 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: opts.helmet || 0xe8ecff, metalness: 0.3, roughness: 0.25 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x050510, metalness: 0.9, roughness: 0.05, emissive: 0x221a00, emissiveIntensity: 0.6 });

  // chassis plate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 3.3), carbon);
  plate.position.y = 0.42; g.add(plate);

  // body shell: side profile extruded across the width
  const s = new THREE.Shape();
  s.moveTo(-1.45, 0.5); s.lineTo(-1.45, 0.98); s.quadraticCurveTo(-1.0, 1.12, -0.62, 1.04);
  s.lineTo(-0.38, 0.82); s.lineTo(0.45, 0.8); s.quadraticCurveTo(1.2, 0.72, 1.7, 0.56);
  s.lineTo(1.7, 0.46); s.lineTo(-1.45, 0.46);
  const body = new THREE.ExtrudeGeometry(s, { depth: 1.15, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3, curveSegments: 10 });
  body.rotateY(-Math.PI / 2); body.translate(0.575, 0, 0);
  const shell = new THREE.Mesh(body, livery); g.add(shell);

  // side pods with light strips
  for (const sx of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 1.7), carbon);
    pod.position.set(sx * 0.86, 0.66, -0.15); g.add(pod);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 1.5), glow);
    strip.position.set(sx * 1.04, 0.7, -0.15); g.add(strip);
  }

  // front wing
  const fw = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.07, 0.45), livery);
  fw.position.set(0, 0.38, 1.72); g.add(fw);
  for (const sx of [-1, 1]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.5), carbon);
    ep.position.set(sx * 1.12, 0.45, 1.72); g.add(ep);
  }

  // rear spoiler
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.12), carbon);
    post.position.set(sx * 0.55, 1.15, -1.32); g.add(post);
  }
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.07, 0.45), livery);
  wing.position.set(0, 1.42, -1.38); wing.rotation.x = -0.12; g.add(wing);
  const wingGlow = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.03, 0.04), glow);
  wingGlow.position.set(0, 1.45, -1.6); g.add(wingGlow);

  // driver
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.5, 12), carbon);
  torso.position.set(0, 1.0, -0.25); g.add(torso);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 16), helmetMat);
  helmet.position.set(0, 1.42, -0.22); g.add(helmet);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.335, 20, 10, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.32, Math.PI * 0.26), visorMat);
  visor.position.copy(helmet.position); g.add(visor);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.42), livery);
  fin.position.set(0, 1.76, -0.28); g.add(fin);

  // wheels
  const wheels = [];
  const wdefs = [
    [0.98, 0.4, 1.12, 0.4, 0.34], [-0.98, 0.4, 1.12, 0.4, 0.34],
    [1.02, 0.48, -1.0, 0.48, 0.48], [-1.02, 0.48, -1.0, 0.48, 0.48],
  ];
  for (const [x, y, z, r, w] of wdefs) {
    const pivot = new THREE.Group(); pivot.position.set(x, y, z);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 22), rubber);
    tire.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.045, 8, 22), glow);
    rim.rotation.y = Math.PI / 2; rim.position.x = Math.sign(x) * (w / 2 + 0.01);
    const spin = new THREE.Group(); spin.add(tire); spin.add(rim);
    pivot.add(spin); g.add(pivot);
    wheels.push({ pivot, spin, front: z > 0 });
  }

  // thrusters + flames
  const flames = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const sx of [-1, 1]) {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.42, 14), carbon);
    can.rotation.x = Math.PI / 2; can.position.set(sx * 0.42, 0.78, -1.52); g.add(can);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.13, 14), glow);
    core.position.set(sx * 0.42, 0.78, -1.74); core.rotation.y = Math.PI; g.add(core);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1, 12, 1, true), flameMat);
    fl.geometry.translate(0, -0.5, 0); fl.rotation.x = -Math.PI / 2;
    fl.position.set(sx * 0.42, 0.78, -1.74); fl.scale.set(1, 0.2, 1); g.add(fl);
    flames.push(fl);
  }

  // underbody mag pods (visible when flipped)
  for (const [x, z] of [[-0.55, 0.9], [0.55, 0.9], [-0.55, -0.7], [0.55, -0.7]]) {
    const pod = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), glow);
    pod.rotation.x = Math.PI / 2; pod.position.set(x, 0.3, z); g.add(pod);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 8, 24), carbon);
    ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.3, z); g.add(ring);
  }

  g.traverse(o => { if (o.isMesh) { o.castShadow = !!opts.shadows; } });

  return {
    group: g,
    wheels,
    flames,
    livery,
    glow,
    setColor(hex) { livery.color.set(hex); },
    // animate wheels/flames: speed in units/s, steer in [-1,1], boost 0..1
    animate(dt, speed, steer, boost) {
      for (const w of wheels) {
        w.spin.rotation.x += (speed * dt) / 0.45;
        if (w.front) w.pivot.rotation.y = steer * 0.45;
      }
      const t = performance.now() * 0.03;
      for (const f of flames) {
        const len = 0.25 + boost * (1.6 + Math.sin(t + f.id) * 0.25) + Math.min(speed / 60, 1) * 0.25;
        f.scale.set(1 + boost * 0.4, len, 1 + boost * 0.4);
        f.material.color.setHex(boost > 0.5 ? 0x8ef3ff : 0xffb02e);
      }
    },
  };
}
