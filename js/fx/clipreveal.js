// Effect 8 · Clip-path reveal. Headings wipe in, the season banner is cut open by scroll,
// and board rows slice in one by one.
import { $, $$, watch, loop, clamp } from './util.js';
import { store, fmtTime, callsign } from '../store.js';

export function initReveals() {
  // Observe each element's unclipped parent: IntersectionObserver honours the target's own
  // clip-path, so a fully clipped element would never report as visible.
  const groups = new Map();
  $$('.clip, .clip-up, .board').forEach(el => {
    const host = el.classList.contains('board') ? el : el.parentElement;
    if (!groups.has(host)) groups.set(host, []);
    groups.get(host).push(el);
  });
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { groups.get(e.target).forEach(el => el.classList.add('in')); io.unobserve(e.target); }
  }), { threshold: 0.1 });
  groups.forEach((_, host) => io.observe(host));
  // safety: anything already on screen at load is revealed right away
  requestAnimationFrame(() => $$('.clip, .clip-up, .board').forEach(el => {
    const r = el.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) el.classList.add('in');
  }));

  const season = $('#season'), s2 = $('.s2', season);
  const vis = watch(season, '0px');
  loop(vis, () => {
    const r = season.getBoundingClientRect();
    const p = clamp((innerHeight - r.top) / (innerHeight + r.height * 0.2));
    s2.style.setProperty('--cp', (p * 140).toFixed(1) + '%');
  });
}

const KART_BOARD = [['MOTH', 41.82], ['KIRA-9', 42.37], ['DUNE', 43.05], ['VEX', 44.6], ['TAKO', 45.12], ['juno', 46.9], ['ORCA', 48.33]];
const FPS_BOARD = [['PIKE', 18450], ['VEX', 15720], ['rhee', 12200], ['nyx', 9980], ['SOL', 8740], ['LUMEN', 7015], ['wren', 5530]];

export function renderBoard() {
  const me = callsign();
  const k = [...KART_BOARD]; const kb = store.get('kartBestLap');
  if (kb) k.push([me, kb, true]);
  k.sort((a, b) => a[1] - b[1]);
  const f = [...FPS_BOARD]; const fb = store.get('fpsBest');
  if (fb) f.push([me, fb, true]);
  f.sort((a, b) => b[1] - a[1]);
  const row = (r, i, val) => `<tr class="${r[2] ? 'you' : ''}" style="transition-delay:${i * 70}ms"><td>${String(i + 1).padStart(2, '0')}</td><td>${esc(r[0])}${r[2] ? ' · you' : ''}</td><td>${val}</td></tr>`;
  $('#tb-kart').innerHTML = k.slice(0, 8).map((r, i) => row(r, i, fmtTime(r[1]))).join('');
  $('#tb-fps').innerHTML = f.slice(0, 8).map((r, i) => row(r, i, r[1].toLocaleString())).join('');
}

export function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
