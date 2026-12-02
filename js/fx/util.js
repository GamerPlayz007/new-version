// Shared helpers for the page effects.
export const fx = { paused: false };
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Visibility tracker: el._vis is true while near the viewport.
export function watch(el, margin = '200px') {
  const st = { on: false };
  new IntersectionObserver(([e]) => { st.on = e.isIntersecting; }, { rootMargin: margin }).observe(el);
  return st;
}

// rAF loop that only calls fn when the visibility state is on and the page isn't covered by a game.
export function loop(vis, fn) {
  let last = performance.now();
  function f(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (vis.on && !fx.paused && !document.hidden) fn(dt, now / 1000);
    requestAnimationFrame(f);
  }
  requestAnimationFrame(f);
}

// Scroll progress of a tall section with a sticky stage: 0 when its top hits the viewport top, 1 at the end.
export function sectionProgress(sec) {
  const r = sec.getBoundingClientRect();
  const range = sec.offsetHeight - innerHeight;
  return range > 0 ? clamp(-r.top / range) : 0;
}

export function hashStr(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
