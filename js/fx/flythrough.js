// Effect 2 · 3D page flythrough. Scroll moves a camera down a corridor of CSS-3D panels.
import { $, $$, watch, loop, sectionProgress, clamp } from './util.js';

export function initFly() {
  const sec = $('#fly'), world = $('#fly-world');
  const panels = $$('.fly-panel', world);
  const depthEl = $('#fly-depth'), bar = $('#fly-bar'), stEl = $('#fly-station');
  const floor = $('.fly-floor', world);
  const GAP = 1500;
  const total = panels.length * GAP;
  floor.style.transform = `translateY(300px) translateZ(${-total / 2}px) rotateX(90deg)`;

  function layout() {
    const sx = clamp(innerWidth / 1300, 0.3, 1);
    panels.forEach((p, i) => {
      p._z = -(i + 1) * GAP;
      const x = +p.dataset.x * sx, y = +p.dataset.y;
      const ry = x > 40 ? -14 : x < -40 ? 14 : 0;
      p.style.transform = `translate(-50%,-50%) translate3d(${x}px,${y}px,${p._z}px) rotateY(${ry}deg)`;
    });
  }
  layout(); addEventListener('resize', layout);

  let cam = 0;
  const vis = watch(sec, '100px');
  loop(vis, dt => {
    const target = sectionProgress(sec) * (total - 450);
    cam += (target - cam) * (1 - Math.exp(-dt * 7));
    world.style.transform = `translateZ(${cam.toFixed(1)}px)`;
    let nearest = 0, nd = 1e9;
    panels.forEach((p, i) => {
      const zr = p._z + cam; // negative = ahead of the camera
      const far = clamp((zr + 5200) / 2000);
      const near = 1 - clamp((zr + 250) / 650);
      const o = far * near;
      p.style.opacity = o.toFixed(3);
      p.style.visibility = o < 0.01 ? 'hidden' : 'visible';
      if (Math.abs(zr) < nd && zr < 300) { nd = Math.abs(zr); nearest = i; }
    });
    depthEl.textContent = String(Math.round(cam / 10)).padStart(4, '0');
    bar.style.transform = `scaleX(${(cam / (total - 450)).toFixed(3)})`;
    stEl.textContent = nearest === panels.length - 1 ? 'TERMINUS' : `STATION ${String(nearest + 1).padStart(2, '0')}`;
  });
}
