// Effect 10 · Agentic build. A build agent narrates its steps in a terminal while its cursor
// assembles the player card: wireframe, avatar, heading, stats, styling, badges.
import { $, $$, hashStr, rng, watch } from './util.js';
import { store, fmtTime } from '../store.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export function initAgent() {
  const log = $('#agent-log'), form = $('#agent-form'), input = $('#callsign');
  const build = $('#build'), card = $('#pcard'), cursor = $('#agent-cursor');
  const nameEl = $('#pc-name'), rankEl = $('#pc-rank'), badges = $('#pc-badges');
  const avCv = $('.p-av canvas', card);
  input.value = store.get('callsign', '');
  let running = false, runId = 0;

  function line(html, cls = '') { const d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  async function type(text, cls, id) {
    const d = line('', cls);
    for (let i = 1; i <= text.length; i++) { if (id !== runId) return; d.textContent = text.slice(0, i); log.scrollTop = log.scrollHeight; await sleep(12); }
  }
  function moveTo(el, dx = 0.5, dy = 0.5) {
    const b = build.getBoundingClientRect(), r = el.getBoundingClientRect();
    cursor.style.transform = `translate(${r.left - b.left + r.width * dx}px,${r.top - b.top + r.height * dy}px)`;
  }
  function reset() {
    card.classList.remove('styled');
    nameEl.textContent = ''; rankEl.style.opacity = 0; avCv.style.opacity = 0;
    $$('.p-stats i', card).forEach(i => i.style.transform = 'scaleX(0)');
    ['#pc-v1', '#pc-v2', '#pc-v3'].forEach(s => $(s).textContent = '--');
    badges.innerHTML = '';
  }

  function avatar(seed) {
    const r = rng(seed), x = avCv.getContext('2d'), S = avCv.width;
    const pal = ['#ffd23f', '#ff4f5e', '#5dffb0', '#7c95ff', '#e8ecff', '#ffb02e'];
    x.fillStyle = '#0a1250'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 6; i++) {
      x.strokeStyle = pal[Math.floor(r() * pal.length)]; x.lineWidth = 4 + r() * 10; x.globalAlpha = 0.9;
      const a = r() * Math.PI * 2;
      x.beginPath(); x.arc(S / 2, S / 2, 20 + i * 14, a, a + 1 + r() * 3.5); x.stroke();
    }
    x.globalAlpha = 1;
    // helmet + visor
    x.fillStyle = '#e8ecff'; x.beginPath(); x.arc(S / 2, S * 0.55, S * 0.24, Math.PI, 0); x.lineTo(S * 0.74, S * 0.72); x.lineTo(S * 0.26, S * 0.72); x.fill();
    x.fillStyle = pal[Math.floor(r() * 4)]; x.fillRect(S * 0.3, S * 0.5, S * 0.4, S * 0.09);
  }

  async function run(name) {
    const id = ++runId; running = true;
    const say = (t, c) => type(t, c, id);
    const alive = () => id === runId;
    log.innerHTML = ''; reset(); cursor.style.opacity = 1;
    const races = store.get('races', 0), games = store.get('fpsGames', 0);
    const lap = store.get('kartBestLap'), best = store.get('fpsBest', 0);
    const t0 = performance.now();

    await say(`> build player-card --callsign ${name}`, 'c'); if (!alive()) return;
    await say('plan: 4 slots (avatar, heading, stats, badges), theme from hub tokens', 'dim');
    moveTo(card, 0.05, 0.05); await sleep(500); if (!alive()) return;
    await say('scaffold <Card/> grid 96px + 1fr', '');
    await sleep(250);

    moveTo($('.p-av', card)); await sleep(650); if (!alive()) return;
    await say(`render <Avatar/> seed=${(hashStr(name) % 0xffff).toString(16)}`, '');
    avatar(hashStr(name)); avCv.style.opacity = 1; await sleep(300);

    moveTo(nameEl, 0, 0.5); await sleep(600); if (!alive()) return;
    await say(`write <Heading/> "${name}"`, '');
    for (let i = 1; i <= name.length; i++) { if (!alive()) return; nameEl.textContent = name.slice(0, i); moveTo(nameEl, 1, 0.5); await sleep(55); }
    const pts = (lap ? Math.max(0, 70 - lap) : 0) * 30 + best / 10 + (races + games) * 40;
    const rank = pts > 2000 ? 'Ace' : pts > 900 ? 'Pilot' : pts > 0 ? 'Cadet' : 'Rookie';
    rankEl.textContent = `Rank · ${rank}`; rankEl.style.opacity = 1;

    moveTo($('.p-stats', card)); await sleep(650); if (!alive()) return;
    await say(`read saves: races=${races} gridlock=${games} best_lap=${lap ? fmtTime(lap) : 'none'}`, 'dim');
    const setBar = (n, frac, txt) => { $(`#pc-b${n}`).style.transform = `scaleX(${Math.max(0.04, Math.min(1, frac))})`; $(`#pc-v${n}`).textContent = txt; };
    setBar(1, lap ? (60 - lap) / 25 : 0, lap ? fmtTime(lap) : '--'); await sleep(220);
    setBar(2, best / 20000, best ? best.toLocaleString() : '--'); await sleep(220);
    setBar(3, (races + games) / 20, String(races + games)); await sleep(400);

    moveTo(card, 0.95, 0.04); await sleep(600); if (!alive()) return;
    await say('style: ultramarine panel, signal border, drop wireframe guides', '');
    card.classList.add('styled'); await sleep(500);

    moveTo(badges, 0.1, 0.5); await sleep(500); if (!alive()) return;
    const list = ['Season 04'];
    if (races) list.push('Drifter'); if (lap && lap < 45) list.push('Sub-45 lap');
    if (games) list.push('Sentinel hunter'); if (best > 10000) list.push('10k club');
    if (list.length === 1) list.push('First flight');
    await say(`attach <Badges/> ${list.length}`, '');
    for (const b of list) { const s = document.createElement('span'); s.textContent = b; badges.appendChild(s); await sleep(40); s.style.transform = 'scale(1)'; await sleep(140); }

    await say(`✓ shipped in ${((performance.now() - t0) / 1000).toFixed(1)}s`, 'ok');
    cursor.style.opacity = 0; running = false;
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    const v = input.value.trim().replace(/\s+/g, '_').slice(0, 16) || 'NOVA';
    store.set('callsign', v); input.value = v;
    run(v);
  });
  window.addEventListener('ns:scores', () => { if (!running && card.classList.contains('styled')) run(store.get('callsign', 'NOVA')); });

  // build once when the section first comes into view
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); run(store.get('callsign', 'NOVA')); } }, { threshold: 0.35 });
  io.observe(build);
  reset();
}
