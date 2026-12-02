// Effect 5 · Genie scroll. The event poster is cut into horizontal strips that funnel
// into the dock icon as you scroll, like a window minimizing.
import { $, watch, loop, sectionProgress, clamp, smooth, lerp } from './util.js';

export function initGenie() {
  const sec = $('#event'), box = $('#genie-box'), tgt = $('#dock-tgt'), badge = $('#dock-badge');
  const tpl = $('#poster-tpl');
  const N = 44;
  let W = 0, H = 0, h = 0, strips = [];

  function build() {
    W = Math.min(540, innerWidth - 32); H = Math.round(W * 0.6); h = H / N;
    box.style.width = W + 'px'; box.style.height = H + 'px';
    box.innerHTML = '';
    strips = [];
    for (let i = 0; i < N; i++) {
      const s = document.createElement('div'); s.className = 'strip';
      s.style.width = W + 'px'; s.style.height = (h + 1.2) + 'px'; s.style.top = '0px';
      const p = tpl.content.firstElementChild.cloneNode(true);
      p.style.width = W + 'px'; p.style.height = H + 'px'; p.style.top = (-i * h) + 'px';
      if (i) p.setAttribute('aria-hidden', 'true');
      s.appendChild(p); box.appendChild(s); strips.push(s);
    }
  }
  build();
  let lw = innerWidth; addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; build(); } });

  let prog = 0, popped = false;
  const vis = watch(sec, '50px');
  loop(vis, dt => {
    const raw = clamp((sectionProgress(sec) - 0.12) / 0.68);
    prog += (raw - prog) * (1 - Math.exp(-dt * 10));
    const br = box.getBoundingClientRect(), tr = tgt.getBoundingClientRect();
    const YT = tr.top - br.top + tr.height * 0.5, XT = tr.left - br.left + tr.width / 2, WT = tr.width * 0.7;
    const t1 = smooth(0, 0.45, prog);          // pinch
    const t2 = clamp((prog - 0.22) / 0.78);     // slide
    // each row's top edge; row i stretches to meet row i+1 so the surface stays continuous
    const ys = new Array(N + 1), tis = new Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const y0 = i * h, yn = y0 / H;
      const ti = clamp(t2 * 1.7 - (1 - yn) * 0.7);
      const e = ti * ti * (3 - 2 * ti);
      ys[i] = lerp(y0, YT, e); tis[i] = ti;
    }
    for (let i = 0; i < N; i++) {
      const y = ys[i];
      const u = clamp((y + (ys[i + 1] - y) / 2) / YT); const s = Math.pow(smooth(0, 1, u), 0.8);
      const fl = lerp(0, XT - WT / 2, s), fr = lerp(W, XT + WT / 2, s);
      const L = lerp(0, fl, t1), R = lerp(W, fr, t1);
      const sx = Math.max(0.001, (R - L) / W), sy = Math.max(0.01, (ys[i + 1] - y) / h);
      strips[i].style.transform = `translate(${L.toFixed(2)}px,${y.toFixed(2)}px) scale(${sx.toFixed(4)},${sy.toFixed(3)})`;
      strips[i].style.opacity = (1 - smooth(0.9, 1, tis[i])).toFixed(3);
    }
    const done = prog > 0.97;
    if (done && !popped) { tgt.classList.remove('pop'); void tgt.offsetWidth; tgt.classList.add('pop'); }
    popped = done; badge.classList.toggle('on', done);
  });
}
