// Effect 4 · Particle disintegration. A dismissed chat message is redrawn to a canvas,
// sampled into particles, and blown away in a sweep from left to right.
import { $, reduced } from './util.js';
import { callsign } from '../store.js';
import { PILOTS } from './momentum.js';

const dust = { cv: null, ctx: null, parts: [], running: false };

function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }

function wrapLines(ctx, text, maxW) {
  const words = text.split(/\s+/); const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

// Paint the message onto an offscreen canvas at 1:1 CSS pixels.
function paint(el) {
  const r = el.getBoundingClientRect();
  const c = document.createElement('canvas'); c.width = Math.ceil(r.width); c.height = Math.ceil(r.height);
  const x = c.getContext('2d');
  x.fillStyle = css('--panel'); x.fillRect(0, 0, c.width, c.height);
  x.strokeStyle = 'rgba(150,170,255,.25)'; x.strokeRect(0.5, 0.5, c.width - 1, c.height - 1);
  const av = el.querySelector('.av'), who = el.querySelector('.who'), txt = el.querySelector('.txt');
  const ar = av.getBoundingClientRect();
  x.fillStyle = av.style.background; x.beginPath(); x.arc(ar.left - r.left + ar.width / 2, ar.top - r.top + ar.height / 2, ar.width / 2, 0, Math.PI * 2); x.fill();
  x.fillStyle = css('--ink'); x.font = `700 11px ${css('--mono')}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(av.textContent, ar.left - r.left + ar.width / 2, ar.top - r.top + ar.height / 2 + 1);
  x.textAlign = 'left'; x.textBaseline = 'top';
  const wr = who.getBoundingClientRect();
  x.font = `400 11.8px ${css('--mono')}`; x.fillStyle = css('--signal');
  x.fillText(who.firstChild.textContent, wr.left - r.left, wr.top - r.top + 2);
  const tr = txt.getBoundingClientRect();
  x.font = `400 14.7px ${css('--body')}`; x.fillStyle = css('--ice');
  wrapLines(x, txt.textContent, tr.width).forEach((l, i) => x.fillText(l, tr.left - r.left, tr.top - r.top + 2 + i * 20.6));
  return { c, r };
}

export function disintegrate(el, step = 2) {
  return new Promise(resolve => {
    if (reduced) { resolve(); return; }
    const { c, r } = paint(el);
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const t0 = performance.now() / 1000, sy = scrollY;
    const batch = [];
    for (let y = 0; y < c.height; y += step) for (let x = 0; x < c.width; x += step) {
      const i = (y * c.width + x) * 4;
      if (d[i + 3] < 10) continue;
      batch.push({
        x: r.left + x, y: r.top + y, ox: r.left + x, oy: r.top + y,
        col: `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`,
        delay: (x / c.width) * 0.55 + Math.random() * 0.25,
        vx: 30 + Math.random() * 120, vy: -20 - Math.random() * 70,
        ph: Math.random() * 6.28, life: 0.9 + Math.random() * 0.6, s: step,
      });
    }
    el.classList.add('gone');
    dust.parts.push({ batch, t0, sy, done: resolve, end: 0.8 + 1.5 });
    if (!dust.running) { dust.running = true; requestAnimationFrame(tick); }
  });
}

function tick() {
  const { cv, ctx } = dust;
  const dpr = Math.min(devicePixelRatio, 2);
  if (cv.width !== innerWidth * dpr || cv.height !== innerHeight * dpr) { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const now = performance.now() / 1000;
  dust.parts = dust.parts.filter(g => {
    const t = now - g.t0, off = g.sy - scrollY;
    for (const p of g.batch) {
      const k = t - p.delay;
      if (k <= 0) { ctx.globalAlpha = 1; ctx.fillStyle = p.col; ctx.fillRect(p.ox, p.oy + off, p.s, p.s); continue; }
      const u = k / p.life;
      if (u >= 1) continue;
      const x = p.ox + p.vx * k + Math.sin(p.ph + k * 5) * 10 * k + 40 * k * k;
      const y = p.oy + off + p.vy * k + Math.cos(p.ph + k * 4) * 8 * k - 30 * k * k;
      ctx.globalAlpha = 1 - u; ctx.fillStyle = p.col;
      const s = p.s * (1 - u * 0.5); ctx.fillRect(x, y, s, s);
    }
    if (t > g.end) { g.done(); return false; }
    return true;
  });
  ctx.globalAlpha = 1;
  if (dust.parts.length) requestAnimationFrame(tick); else { dust.running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}

const SEED = [
  ['KIRA-9', 'anyone up for Drift Cup practice? need two more for a full grid', '2m'],
  ['VEX', 'gridlock wave 12 is brutal, the heavies come in threes', '2m'],
  ['MOTH', 'tip: release a drift on the straight, not mid-corner. purple boost lasts way longer', '1m'],
  ['DUNE', 'new livery drop in the garage, mint looks clean', '1m'],
  ['juno', 'squad "static" recruiting, EU evenings', 'now'],
];
const CHATTER = [
  'gg everyone, that last lap was chaos', 'who keeps pulsing me on the final straight', 'drones flank from the alleys, watch your six',
  'best lap 0:41 and change, can anyone beat it?', 'queue for finals opens friday', 'is the hairpin after the chicane drift-able?',
  'stacked three purple boosts in one lap', 'reload behind cover, they lead their shots', 'see you in the lobby',
];

function colorFor(name) { const p = PILOTS.find(p => p[0] === name); return p ? p[1] : '#ffd23f'; }

export function initFeed() {
  dust.cv = $('#dust'); dust.ctx = dust.cv.getContext('2d');
  const box = $('#msgs');

  function add(name, text, time = 'now', prepend = false) {
    const m = document.createElement('div');
    m.className = 'msg';
    m.innerHTML = `<div class="av"></div><div><div class="who"></div><div class="txt"></div></div><button class="x" type="button" aria-label="Dismiss message">×</button>`;
    const av = m.querySelector('.av'); av.textContent = name.slice(0, 2).toUpperCase(); av.style.background = colorFor(name);
    m.querySelector('.who').innerHTML = `${''}<span></span>`;
    m.querySelector('.who').prepend(document.createTextNode(name));
    m.querySelector('.who span').textContent = time;
    m.querySelector('.txt').textContent = text;
    m.querySelector('.x').addEventListener('click', () => dismiss(m));
    if (prepend) box.prepend(m); else box.appendChild(m);
    box.scrollTop = box.scrollHeight;
    while (box.children.length > 14) box.firstElementChild.remove();
    return m;
  }
  async function dismiss(m, step) {
    if (m._going) return; m._going = true;
    await disintegrate(m, step);
    const h = m.offsetHeight; m.style.height = h + 'px'; m.style.overflow = 'hidden';
    requestAnimationFrame(() => { m.style.height = '0px'; m.style.paddingTop = m.style.paddingBottom = '0px'; m.style.marginTop = '-10px'; m.style.borderWidth = '0'; });
    setTimeout(() => m.remove(), 380);
  }

  SEED.forEach(s => add(...s));

  $('#clear-feed').addEventListener('click', () => {
    [...box.children].forEach((m, i) => setTimeout(() => dismiss(m, 3), i * 140));
  });
  $('#chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('#chat-in'); const v = inp.value.trim(); if (!v) return;
    add(callsign(), v); inp.value = '';
    setTimeout(() => add(PILOTS[Math.floor(Math.random() * 6)][0], ['o7', 'same', 'lets go', 'see you on the grid', 'based'][Math.floor(Math.random() * 5)]), 1600);
  });
  let i = 0;
  setInterval(() => {
    if (document.hidden) return;
    const p = PILOTS[(i * 5 + 3) % PILOTS.length][0];
    add(p, CHATTER[i % CHATTER.length]); i++;
  }, 9000);
}
