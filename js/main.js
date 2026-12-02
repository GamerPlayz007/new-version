import { initLiquid } from './fx/liquid.js';
import { initFly } from './fx/flythrough.js';
import { initCarousel } from './fx/carousel.js';
import { initGarage } from './fx/garage.js';
import { initPit } from './fx/momentum.js';
import { initFeed } from './fx/disintegrate.js';
import { initGenie } from './fx/genie.js';
import { initReveals, renderBoard } from './fx/clipreveal.js';
import { initAgent } from './fx/agent.js';
import { launchGame } from './games/shell.js';

const inits = { initLiquid, initFly, initCarousel, initGarage, initPit, initFeed, initGenie, initReveals, renderBoard, initAgent };
for (const [name, fn] of Object.entries(inits)) {
  try { fn(); } catch (err) { console.error(`[nullspace] ${name} failed`, err); }
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-launch]');
  if (b) { e.preventDefault(); launchGame(b.dataset.launch); }
});
addEventListener('ns:scores', renderBoard);

// ambient numbers in the nav and hero HUD
const oc = document.getElementById('online-count'), ping = document.getElementById('hud-ping');
let online = 2481;
setInterval(() => {
  online += Math.round((Math.random() - 0.48) * 14);
  oc.textContent = online.toLocaleString();
  ping.textContent = 14 + Math.floor(Math.random() * 9);
}, 2200);
