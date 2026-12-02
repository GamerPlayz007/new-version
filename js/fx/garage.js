// Effect 6 · 3D product flip. Scroll spins the kart, flips it onto its back to show the underbody, and sets it down again.
import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { buildKart } from '../kart-model.js';
import { store, KART_COLORS } from '../store.js';
import { $, $$, watch, loop, sectionProgress, smooth } from './util.js';

export function initGarage() {
  const sec = $('#garage'), cv = $('#garage-canvas');
  const specs = $$('.spec', sec), deg = $('#garage-deg');

  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 6, 5); scene.add(key);
  const rimC = new THREE.DirectionalLight(0xff4f5e, 2.2); rimC.position.set(-5, 2, -5); scene.add(rimC);
  const rimS = new THREE.DirectionalLight(0x5c7cff, 1.6); rimS.position.set(5, 1, -4); scene.add(rimS);

  // turntable
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.25, 64), new THREE.MeshStandardMaterial({ color: 0x050a2c, metalness: 0.25, roughness: 0.85 }));
  plat.position.y = -0.13; scene.add(plat);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.025, 8, 128), ringMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.012, 6, 160), new THREE.MeshBasicMaterial({ color: 0x3d5cff, transparent: true, opacity: 0.6 }));
  halo.rotation.x = Math.PI / 2; halo.position.y = 1.4; scene.add(halo);

  const kart = buildKart(store.get('kartColor', '#ffd23f'));
  const pivot = new THREE.Group(); scene.add(pivot);
  kart.group.position.set(0, -0.9, 0); // rotate about the body center
  pivot.add(kart.group); pivot.position.y = 0.9;

  // swatches
  const sw = $('#swatches');
  const cur = store.get('kartColor', '#ffd23f');
  KART_COLORS.forEach(c => {
    const b = document.createElement('button');
    b.type = 'button'; b.style.setProperty('--c', c.hex); b.title = c.name; b.setAttribute('aria-label', c.name);
    b.setAttribute('aria-pressed', String(c.hex === cur));
    b.addEventListener('click', () => {
      store.set('kartColor', c.hex); kart.setColor(c.hex);
      $$('button', sw).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    });
    sw.appendChild(b);
  });

  // drag to orbit
  let dragYaw = 0, dragVel = 0, dragging = null;
  const stage = $('.garage-stage', sec);
  stage.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; dragging = e.clientX; dragVel = 0; });
  addEventListener('pointermove', e => { if (dragging == null) return; const dx = e.clientX - dragging; dragging = e.clientX; dragYaw += dx * 0.01; dragVel = dx * 0.01; });
  addEventListener('pointerup', () => { dragging = null; });

  function resize() {
    const w = cv.clientWidth, h = cv.clientHeight;
    renderer.setSize(w, h, false); cam.aspect = w / h;
    const narrow = w < 860;
    cam.fov = narrow ? 42 : 28; cam.position.set(0, 3.4, narrow ? 17 : 15.5);
    cam.lookAt(0, 1.3, 0); cam.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  let p = 0;
  const vis = watch(sec, '100px');
  loop(vis, (dt, t) => {
    p += (sectionProgress(sec) - p) * (1 - Math.exp(-dt * 6));
    if (dragging == null) { dragYaw += dragVel; dragVel *= Math.pow(0.92, dt * 60); }
    const yaw = -0.6 + p * Math.PI * 2 + dragYaw;
    const f1 = smooth(0.32, 0.47, p), f2 = smooth(0.66, 0.82, p);
    const roll = (f1 + f2) * Math.PI;
    const lift = Math.sin(f1 * Math.PI) * 1.1 + Math.sin(f2 * Math.PI) * 1.1 + (f1 - f2) * 0.6;
    pivot.rotation.set(0, yaw, 0);
    pivot.rotateZ(roll);
    pivot.position.y = 0.9 + lift + Math.sin(t * 1.4) * 0.04;
    kart.animate(dt, 6, Math.sin(t * 0.7) * 0.4, 0);
    halo.rotation.z = t * 0.2; halo.position.y = 1.4 + Math.sin(t) * 0.1;
    ringMat.color.setHex(f1 > 0.5 && f2 < 0.5 ? 0x5ce1ff : 0xffd23f);
    specs.forEach((s, i) => {
      const a = +s.dataset.at, b = specs[i + 1] ? +specs[i + 1].dataset.at : 1.01;
      s.classList.toggle('on', p >= a && p < b);
    });
    deg.textContent = String(Math.round(((yaw * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0');
    renderer.render(scene, cam);
  });
}
