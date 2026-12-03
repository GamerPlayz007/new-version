# Nullspace Arcade

A futuristic social hub with built-in minigames. Plain HTML, CSS and ES modules, with no build step. Three.js r160 is vendored in `js/vendor/`.

## Run it

ES modules need to be served over HTTP; opening the file directly won't work.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. It also works as-is on GitHub Pages.

## Games

| Game | File | Controls |
| --- | --- | --- |
| **Neon Drift GP**: kart racing, 6 karts, 3 laps, drift boosts, items (Turbo / Pulse / Shield) | `js/games/kart.js` | W/S or ↑/↓ drive, A/D or ←/→ steer, Space/Shift drift, E item, Esc pause |
| **Gridlock: City Ops**: first-person wave shooter in a night city | `js/games/fps.js` | Mouse look (click to capture), click fire, WASD move, Shift sprint, Space jump, R reload, arrow keys look |

Both games have on-screen touch controls on phones and tablets. Scores, your callsign and your kart color are saved in `localStorage`.

## The ten page effects

| # | Effect | Where | File |
| --- | --- | --- | --- |
| 1 | Liquid cursor reveal | Hero | `js/fx/liquid.js` |
| 2 | 3D page flythrough | "Fly through the hub" | `js/fx/flythrough.js` |
| 3 | Object click momentum | Lobby zero-g pit | `js/fx/momentum.js` |
| 4 | Particle disintegration | Lobby chat (dismiss / clear all) | `js/fx/disintegrate.js` |
| 5 | Genie scroll | Tonight's event poster → dock | `js/fx/genie.js` |
| 6 | 3D product flip | Garage kart | `js/fx/garage.js` |
| 7 | Hyperspace tunnel | Transition into and out of games | `js/fx/hyperspace.js` |
| 8 | Clip-path reveal | Headings, season banner, board rows, card art | `js/fx/clipreveal.js` |
| 9 | Cylinder carousel | Arcade game picker | `js/fx/carousel.js` |
| 10 | Agentic build | Player card builder | `js/fx/agent.js` |

## Layout

```
index.html          page markup + all CSS
js/main.js          boots every effect, wires the Play buttons
js/games/shell.js   opens/closes a game with the hyperspace warp
js/games/common.js  shared renderer, menus, input, touch pad helpers
js/kart-model.js    the KX-7 kart (garage + race)
js/store.js         localStorage saves
js/sfx.js           synthesized sound effects (Web Audio)
```

The online count, lobby players, chat chatter and season board rivals are simulated. There's no backend yet.

## Deploy

**Render:** New → Blueprint → pick this repo. `render.yaml` sets it up as a free static site with no build step.

**Railway:** New Project → Deploy from GitHub repo → pick this repo. Railway detects `package.json` and runs `npm start` (the `serve` static server on `$PORT`). Then open Settings → Networking → Generate Domain.
