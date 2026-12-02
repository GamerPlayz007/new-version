// Effect 3 · Object click momentum. Player orbs float in a zero-g pit; click to knock, drag to throw.
import { $, watch, loop } from './util.js';

export const PILOTS = [
  ['KIRA-9', '#ffd23f', 'Racing · lap 2/3'], ['VEX', '#ff4f5e', 'In Gridlock · wave 7'], ['MOTH', '#e8ecff', 'In lobby'],
  ['DUNE', '#5dffb0', 'Racing · lap 3/3'], ['ORCA', '#7c95ff', 'Idle · 4 min'], ['juno', '#ffb02e', 'In lobby'],
  ['rhee', '#ff8fa0', 'In Gridlock · wave 2'], ['SOL', '#ffe58a', 'Queued · Drift Cup'], ['nyx', '#b4c1ff', 'In lobby'],
  ['TAKO', '#9effd1', 'Racing · lap 1/3'], ['LUMEN', '#ffd23f', 'Garage'], ['wren', '#ff6b7a', 'In lobby'],
  ['Ø', '#e8ecff', 'Spectating'], ['PIKE', '#7c95ff', 'In Gridlock · wave 11'],
];

export function initPit() {
  const pit = $('#pit'), tip = $('#orb-tip');
  const small = () => pit.clientWidth < 520;
  let W = pit.clientWidth, H = pit.clientHeight;
  const orbs = PILOTS.map(([name, color, status], i) => {
    const r = (small() ? 20 : 26) + ((i * 7) % 5) * (small() ? 4 : 6);
    const el = document.createElement('div');
    el.className = 'orb';
    el.style.width = el.style.height = r * 2 + 'px';
    el.style.background = `radial-gradient(circle at 35% 30%, #fff8, transparent 45%), ${color}`;
    el.style.fontSize = Math.max(10, r * 0.38) + 'px';
    el.innerHTML = `${name.slice(0, 2).toUpperCase()}<span class="st" style="background:${status.startsWith('Idle') ? '#8f99cf' : '#5dffb0'}"></span>`;
    el.setAttribute('aria-label', `${name}: ${status}`);
    pit.appendChild(el);
    return { el, name, status, r, m: r * r, x: 0, y: 0, vx: (Math.random() - .5) * 80, vy: (Math.random() - .5) * 80, sq: 0 };
  });
  $('#pit-count').textContent = orbs.length;

  // place without overlap
  for (const o of orbs) {
    for (let tries = 0; tries < 200; tries++) {
      o.x = o.r + Math.random() * (W - 2 * o.r); o.y = o.r + 30 + Math.random() * (H - 2 * o.r - 30);
      if (orbs.every(b => b === o || !b.x || Math.hypot(b.x - o.x, b.y - o.y) > b.r + o.r + 4)) break;
    }
  }
  addEventListener('resize', () => { W = pit.clientWidth; H = pit.clientHeight; });

  let grab = null, down = null;
  const local = e => { const r = pit.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hitOrb = p => orbs.find(o => Math.hypot(o.x - p.x, o.y - p.y) < o.r);

  pit.addEventListener('pointerdown', e => {
    const p = local(e); const o = hitOrb(p);
    down = { ...p, t: performance.now() };
    pit.setPointerCapture(e.pointerId);
    if (o) { grab = { o, ox: o.x - p.x, oy: o.y - p.y, px: p.x, py: p.y, vx: 0, vy: 0, moved: 0 }; }
  });
  pit.addEventListener('pointermove', e => {
    const p = local(e);
    const o = grab ? grab.o : hitOrb(p);
    if (o) {
      tip.textContent = `${o.name} · ${o.status}`; tip.style.opacity = 1;
      tip.style.transform = `translate(${Math.min(p.x + 14, W - 200)}px,${p.y + 16}px)`;
    } else tip.style.opacity = 0;
    if (!grab) return;
    const g = grab, dx = p.x - g.px, dy = p.y - g.py;
    g.moved += Math.abs(dx) + Math.abs(dy);
    g.vx = g.vx * 0.5 + dx * 60 * 0.5; g.vy = g.vy * 0.5 + dy * 60 * 0.5;
    g.px = p.x; g.py = p.y;
    if (g.moved > 4) { g.o.x = p.x + g.ox; g.o.y = p.y + g.oy; g.o.vx = g.vx; g.o.vy = g.vy; }
  });
  pit.addEventListener('pointerleave', () => { if (!grab) tip.style.opacity = 0; });
  const release = e => {
    const p = local(e);
    if (grab) {
      const g = grab;
      if (g.moved <= 4) {
        // click: knock the orb away from the click point
        let dx = g.o.x - p.x, dy = g.o.y - p.y; const d = Math.hypot(dx, dy) || 1;
        if (d < 3) { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dy = Math.sin(a); } else { dx /= d; dy /= d; }
        const kick = 900 + Math.random() * 400;
        g.o.vx += dx * kick; g.o.vy += dy * kick; g.o.sq = 1;
      } else { g.o.vx = g.vx * 1.2; g.o.vy = g.vy * 1.2; }
      grab = null;
    } else if (down) {
      // click on empty space: shockwave
      for (const o of orbs) {
        const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1;
        const f = Math.max(0, 1 - d / 260) * 1100;
        o.vx += dx / d * f; o.vy += dy / d * f;
      }
      ripple(p);
    }
    down = null;
  };
  pit.addEventListener('pointerup', release);
  pit.addEventListener('pointercancel', () => { grab = null; down = null; });

  function ripple(p) {
    const r = document.createElement('div');
    r.style.cssText = `position:absolute;left:${p.x}px;top:${p.y}px;width:20px;height:20px;margin:-10px;border:1px solid var(--signal);border-radius:50%;pointer-events:none;transition:transform .6s ease-out,opacity .6s`;
    pit.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = 'scale(22)'; r.style.opacity = '0'; });
    setTimeout(() => r.remove(), 700);
  }

  const vis = watch(pit);
  loop(vis, (dt, t) => {
    const sub = 3, h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (const o of orbs) {
        if (grab && grab.o === o && grab.moved > 4) continue;
        // gentle zero-g drift keeps things alive
        o.vx += Math.sin(t * 0.7 + o.r) * 6 * h; o.vy += Math.cos(t * 0.5 + o.r * 1.3) * 6 * h;
        const damp = Math.pow(0.55, h); o.vx *= damp; o.vy *= damp;
        o.x += o.vx * h; o.y += o.vy * h;
        if (o.x < o.r) { o.x = o.r; o.vx = Math.abs(o.vx) * 0.82; o.sq = Math.min(1, Math.abs(o.vx) / 600); }
        if (o.x > W - o.r) { o.x = W - o.r; o.vx = -Math.abs(o.vx) * 0.82; o.sq = Math.min(1, Math.abs(o.vx) / 600); }
        if (o.y < o.r) { o.y = o.r; o.vy = Math.abs(o.vy) * 0.82; o.sq = Math.min(1, Math.abs(o.vy) / 600); }
        if (o.y > H - o.r) { o.y = H - o.r; o.vy = -Math.abs(o.vy) * 0.82; o.sq = Math.min(1, Math.abs(o.vy) / 600); }
      }
      for (let i = 0; i < orbs.length; i++) for (let j = i + 1; j < orbs.length; j++) {
        const a = orbs[i], b = orbs[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
        if (d >= min || d === 0) continue;
        const nx = dx / d, ny = dy / d, ov = min - d, tm = a.m + b.m;
        a.x -= nx * ov * (b.m / tm); a.y -= ny * ov * (b.m / tm);
        b.x += nx * ov * (a.m / tm); b.y += ny * ov * (a.m / tm);
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv < 0) {
          const j2 = -(1.85) * rv / (1 / a.m + 1 / b.m);
          a.vx -= j2 * nx / a.m; a.vy -= j2 * ny / a.m; b.vx += j2 * nx / b.m; b.vy += j2 * ny / b.m;
          const s = Math.min(1, -rv / 700); a.sq = Math.max(a.sq, s); b.sq = Math.max(b.sq, s);
        }
      }
    }
    for (const o of orbs) {
      o.sq *= Math.pow(0.02, dt);
      const sp = Math.hypot(o.vx, o.vy), ang = Math.atan2(o.vy, o.vx) * 180 / Math.PI;
      const st = 1 + Math.min(sp / 3000, 0.18) + o.sq * 0.12;
      o.el.style.transform = `translate(${(o.x - o.r).toFixed(1)}px,${(o.y - o.r).toFixed(1)}px) rotate(${ang.toFixed(1)}deg) scale(${st.toFixed(3)},${(1 / st).toFixed(3)}) rotate(${(-ang).toFixed(1)}deg)`;
    }
  });
}
