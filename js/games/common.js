// Shared pieces for the games: renderer, HUD scaffolding, menus, input, touch pads, cleanup.
import * as THREE from 'three';

export const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export function makeRenderer(host) {
  const wrap = document.createElement('div'); wrap.className = 'gcanvas'; host.appendChild(wrap);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  wrap.appendChild(renderer.domElement);
  return renderer;
}

export function el(tag, cls, html, parent) {
  const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e;
}

export function menu(host, { title, body = '', buttons = [] }) {
  const m = el('div', 'gmenu', null, host);
  const box = el('div', 'box', `<h2>${title}</h2>${body}`, m);
  const acts = el('div', 'acts', null, box);
  buttons.forEach(([label, fn, ghost]) => {
    const b = el('button', 'btn' + (ghost ? ' ghost' : ''), label, acts); b.type = 'button';
    b.addEventListener('click', e => { e.stopPropagation(); fn(); });
  });
  setTimeout(() => acts.querySelector('button')?.focus({ preventScroll: true }), 30);
  return { root: m, close() { m.remove(); } };
}

export function keyInput() {
  const keys = new Set(); const pressed = new Set();
  const block = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  const down = e => { if (e.target.tagName === 'INPUT') return; if (block.has(e.code)) e.preventDefault(); if (!keys.has(e.code)) pressed.add(e.code); keys.add(e.code); };
  const up = e => keys.delete(e.code);
  const blur = () => keys.clear();
  addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', blur);
  return {
    keys,
    has: (...c) => c.some(k => keys.has(k)),
    hit: c => { const h = pressed.has(c); pressed.delete(c); return h; },
    flush: () => pressed.clear(),
    dispose() { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur); },
  };
}

// On-screen buttons for touch devices. defs: [{id,label,side:'l'|'r'}]
export function touchPad(host, defs) {
  const state = {};
  const pad = el('div', 'touchpad' + (isTouch ? ' on' : ''), null, host);
  const L = el('div', 'grp', null, pad), R = el('div', 'grp', null, pad);
  defs.forEach(d => {
    const b = el('button', '', d.label, d.side === 'l' ? L : R); b.type = 'button';
    const on = e => { e.preventDefault(); state[d.id] = true; b.classList.add('hold'); };
    const off = e => { e.preventDefault(); state[d.id] = false; b.classList.remove('hold'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  });
  return state;
}

export function disposeScene(scene, renderer) {
  scene.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    ms.forEach(m => { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); });
  });
  if (scene.environment) scene.environment.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  renderer.domElement.remove();
}

export function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

export function skyDome(top = '#02041a', mid = '#0b1a7a', horizon = '#ff4f5e') {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, mid: { value: new THREE.Color(mid) }, hor: { value: new THREE.Color(horizon) } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 top, mid, hor; varying vec3 vp;
      float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
      void main(){ float y = vp.y;
        vec3 c = mix(mid, top, smoothstep(0.05, 0.6, y));
        c = mix(hor, c, smoothstep(-0.02, 0.16, y));
        vec3 q = floor(vp*320.); float s = step(0.997, h(q)) * smoothstep(0.1, 0.4, y);
        c += vec3(s);
        gl_FragColor = vec4(c, 1.); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat);
  m.renderOrder = -1;
  return m;
}
