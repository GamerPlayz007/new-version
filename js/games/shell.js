// Opens a game in the full-screen layer: warp in, mount, warp out. Exit reverses it.
import { fx } from '../fx/util.js';
import { warpIn, warpOut } from '../fx/hyperspace.js';
import { audioInit, sfx } from '../sfx.js';

const layer = document.getElementById('game-layer');
let current = null, busy = false, lastFocus = null;

const loaders = {
  kart: () => import('./kart.js'),
  fps: () => import('./fps.js'),
};

export async function launchGame(id) {
  if (busy || current || !loaders[id]) return;
  busy = true; lastFocus = document.activeElement;
  audioInit(); sfx.whoosh();
  const modP = loaders[id]();
  await warpIn();
  fx.paused = true;
  try {
    const mod = await modP;
    layer.innerHTML = ''; layer.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    current = mod.start(layer, { exit: exitGame });
  } catch (err) {
    console.error(err);
    layer.classList.remove('on'); fx.paused = false; document.documentElement.style.overflow = '';
  }
  await warpOut();
  busy = false;
}

export async function exitGame() {
  if (!current || busy) return;
  busy = true;
  if (document.pointerLockElement) document.exitPointerLock();
  await warpIn();
  try { current.dispose(); } catch (e) { console.error(e); }
  current = null;
  layer.classList.remove('on'); layer.innerHTML = '';
  document.documentElement.style.overflow = '';
  fx.paused = false;
  dispatchEvent(new Event('ns:scores'));
  await warpOut();
  busy = false;
  lastFocus?.focus?.({ preventScroll: true });
}
