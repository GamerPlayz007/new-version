// Tiny synthesized sound kit. The context is created on the first user gesture.
let ctx = null, master = null, muted = false;

export function audioInit() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  } catch { ctx = null; }
  return ctx;
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.35; }
export function isMuted() { return muted; }

function noiseBuffer(dur) {
  const len = Math.floor(ctx.sampleRate * dur);
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

export const sfx = {
  beep(freq = 660, dur = 0.12, type = 'square', vol = 0.3) {
    if (!ctx) return; const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq; o.connect(g); g.connect(master);
    env(g, t, 0.005, vol, dur); o.start(t); o.stop(t + dur + 0.05);
  },
  shot() {
    if (!ctx) return; const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(0.12);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.1);
    const g = ctx.createGain(); env(g, t, 0.002, 0.5, 0.1);
    n.connect(f); f.connect(g); g.connect(master); n.start(t);
    const o = ctx.createOscillator(), g2 = ctx.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.08);
    o.connect(g2); g2.connect(master); env(g2, t, 0.002, 0.12, 0.08); o.start(t); o.stop(t + 0.12);
  },
  boom(vol = 0.6) {
    if (!ctx) return; const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(0.7);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1200, t); f.frequency.exponentialRampToValueAtTime(80, t + 0.6);
    const g = ctx.createGain(); env(g, t, 0.01, vol, 0.6);
    n.connect(f); f.connect(g); g.connect(master); n.start(t);
  },
  hit() { this.beep(1400, 0.05, 'triangle', 0.25); },
  hurt() { this.beep(160, 0.18, 'sawtooth', 0.3); },
  whoosh() {
    if (!ctx) return; const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(0.8);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.6);
    const g = ctx.createGain(); env(g, t, 0.15, 0.4, 0.6);
    n.connect(f); f.connect(g); g.connect(master); n.start(t);
  },
  thud() { this.beep(90, 0.15, 'sine', 0.5); },
  pickup() { this.beep(880, 0.07, 'square', 0.2); setTimeout(() => this.beep(1320, 0.1, 'square', 0.2), 70); },
  engine() {
    // returns a controller for a continuous engine tone
    if (!ctx) return { set() {}, stop() {} };
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 900;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(master); g.gain.value = 0.0;
    o.start(); o2.start();
    return {
      set(speed01, boost) {
        const t = ctx.currentTime;
        o.frequency.setTargetAtTime(55 + speed01 * 160 + (boost ? 40 : 0), t, 0.05);
        o2.frequency.setTargetAtTime(27 + speed01 * 80, t, 0.05);
        g.gain.setTargetAtTime(0.05 + speed01 * 0.07, t, 0.1);
      },
      stop() { try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); o.stop(ctx.currentTime + 0.3); o2.stop(ctx.currentTime + 0.3); } catch {} },
    };
  },
};
