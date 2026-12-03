// Effect 9 · Cylinder carousel. Cards sit on a CSS-3D drum; drag with inertia, snap to the front.
import { $, watch, loop, reduced } from './util.js';

export const GAMES = [
  { id: 'kart', title: 'Neon Drift GP', genre: 'Kart racing', desc: 'Six karts, two circuits, three laps. Drift to charge a boost, fly off crests, drop mines.', art: 'kart', live: 1204, play: true },
  { id: 'fps', title: 'Gridlock: City Ops', genre: 'Arena shooter', desc: 'Hold the plaza against drone waves on two maps. Rifle, rail lance, grenades, and a boss every fifth wave.', art: 'city', live: 877, play: true },
  { id: 'golf', title: 'Orbital Golf', genre: 'Physics · 1–4', desc: 'Putt around small planets and slingshot past their moons.', art: 'lock', soon: 'In the hangar' },
  { id: 'tide', title: 'Tide Runner', genre: 'Endless runner', desc: 'Outrun a rising sea of static across a collapsing skyline.', art: 'lock', soon: 'In the hangar' },
  { id: 'chess', title: 'Signal Chess', genre: 'Strategy · 1v1', desc: 'Chess where every piece moves on a fifteen-second pulse.', art: 'lock', soon: 'In the hangar' },
  { id: 'void', title: 'Voidball', genre: 'Sports · 3v3', desc: 'Zero-g handball in a spinning glass cylinder.', art: 'lock', soon: 'Planned' },
  { id: 'heist', title: 'Night Market', genre: 'Co-op heist', desc: 'Four pilots, one vault, forty seconds of blackout.', art: 'lock', soon: 'Planned' },
  { id: 'pulse', title: 'Pulse Lines', genre: 'Rhythm', desc: 'Ride the hub soundtrack on a six-lane light track.', art: 'lock', soon: 'Planned' },
];

export function initCarousel() {
  const stage = $('#arcade-stage'), cyl = $('#cyl'), label = $('#cyl-label');
  const n = GAMES.length, step = 360 / n;
  const cards = GAMES.map((g, i) => {
    const el = document.createElement('article');
    el.className = 'gcard';
    el.innerHTML = `
      <div class="art art-${g.art}"><span class="tag">${g.play ? 'Live' : g.soon}</span><div class="a1"></div><div class="a2"></div></div>
      <div class="meta">
        <span class="label">${g.genre}</span>
        <h3>${g.title}</h3>
        <p>${g.desc}</p>
        <div class="row">${g.play ? `<span class="live num">● ${g.live.toLocaleString()} playing</span>` : '<span>Not yet open</span>'}
        <button class="play" type="button" ${g.play ? `data-launch="${g.id}"` : 'disabled'}>${g.play ? 'Play' : 'Locked'}</button></div>
      </div>`;
    const art = el.querySelector('.art');
    art.addEventListener('pointermove', e => {
      const r = art.getBoundingClientRect();
      art.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
      art.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
    });
    cyl.appendChild(el);
    return el;
  });

  let R = 0;
  function layout() {
    const w = cards[0].offsetWidth;
    R = Math.round(w / 2 / Math.tan(Math.PI / n)) + 34;
    cards.forEach((c, i) => { c.style.transform = `rotateY(${i * step}deg) translateZ(${R}px)`; });
  }
  layout(); addEventListener('resize', layout);

  let angle = 0, vel = 0, drag = null, moved = 0, front = -1;
  const target = () => Math.round(angle / step) * step;
  let snapTo = null;

  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, t: performance.now(), id: e.pointerId, cap: false }; moved = 0; vel = 0;
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x; drag.x = e.clientX;
    moved += Math.abs(dx);
    if (moved > 6 && !drag.cap) { drag.cap = true; snapTo = null; try { stage.setPointerCapture(drag.id); } catch {} }
    if (!drag.cap) return;
    const now = performance.now(), dtm = Math.max(1, now - drag.t); drag.t = now;
    angle += dx * 0.22;
    vel = (dx * 0.22) / dtm * 16;
  });
  const end = () => { drag = null; };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  // swallow clicks that were really drags; clicking a side card brings it to the front
  stage.addEventListener('click', e => {
    if (moved > 6) { e.stopPropagation(); e.preventDefault(); return; }
    const card = e.target.closest('.gcard');
    if (card && !card.classList.contains('front')) {
      e.stopPropagation(); e.preventDefault();
      go(cards.indexOf(card));
    }
  }, true);

  function go(i) {
    // rotate the shortest way to card i
    const cur = ((-angle / step) % n + n) % n;
    let d = i - Math.round(cur); if (d > n / 2) d -= n; if (d < -n / 2) d += n;
    snapTo = target() - d * step; vel = 0;
  }
  const nudge = d => { snapTo = (snapTo ?? target()) - d * step; vel = 0; };
  $('#cyl-prev').addEventListener('click', () => nudge(-1));
  $('#cyl-next').addEventListener('click', () => nudge(1));
  stage.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { nudge(-1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { nudge(1); e.preventDefault(); }
    if (e.key === 'Enter') { const b = cards[front]?.querySelector('[data-launch]'); if (b) b.click(); }
  });

  const vis = watch(stage);
  loop(vis, dt => {
    if (!drag) {
      if (snapTo == null && Math.abs(vel) > 0.08) { angle += vel; vel *= Math.pow(0.9, dt * 60); }
      else {
        if (snapTo == null) snapTo = target();
        const k = reduced ? 1 : 1 - Math.exp(-dt * 9);
        angle += (snapTo - angle) * k;
        if (Math.abs(snapTo - angle) < 0.01) { angle = snapTo; }
      }
    }
    cyl.style.transform = `translateZ(${-R}px) rotateY(${angle.toFixed(2)}deg)`;
    const f = ((Math.round(-angle / step) % n) + n) % n;
    cards.forEach((c, i) => {
      let rel = ((i * step + angle) % 360 + 360) % 360; if (rel > 180) rel -= 360;
      const k = Math.cos(rel * Math.PI / 180);
      c.style.filter = `brightness(${(0.35 + 0.65 * Math.max(0, k)).toFixed(2)})`;
    });
    if (f !== front) {
      cards[front]?.classList.remove('front');
      front = f; cards[f].classList.add('front');
      label.textContent = GAMES[f].title;
    }
  });
}
