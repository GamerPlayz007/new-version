// Per-browser saves. Every access is guarded: storage can be missing or throw.
const KEY = 'nullspace:v1';
let cache = null;

function load() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cache = {}; }
  return cache;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* ignore */ }
}

export const store = {
  get(k, d) { const v = load()[k]; return v === undefined ? d : v; },
  set(k, v) { load()[k] = v; save(); emit(k, v); },
};

const subs = new Set();
function emit(k, v) { subs.forEach(fn => fn(k, v)); }
export function onStore(fn) { subs.add(fn); return () => subs.delete(fn); }

export const KART_COLORS = [
  { id: 'signal', name: 'Signal', hex: '#ffd23f' },
  { id: 'coral', name: 'Coral', hex: '#ff4f5e' },
  { id: 'ice', name: 'Ice', hex: '#e8ecff' },
  { id: 'mint', name: 'Mint', hex: '#5dffb0' },
  { id: 'ultra', name: 'Ultra', hex: '#3d5cff' },
  { id: 'graphite', name: 'Graphite', hex: '#2a2f45' },
];

export function fmtTime(s) {
  if (s == null || !isFinite(s)) return '--';
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, '0')}`;
}

export function callsign() { return store.get('callsign', 'YOU'); }
