# Nullspace Arcade

A futuristic social hub with built-in minigames. Plain HTML, CSS and ES modules, with no build step. Three.js r160 is vendored in `js/vendor/`.

## Run it

ES modules need to be served over HTTP; opening the file directly won't work.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. It also works as-is on GitHub Pages.

## Games

### Neon Drift GP (`js/games/kart.js`, tracks in `js/games/kart-tracks.js`)

Kart racing against five AI karts, three laps.

- **Tracks:** *Chroma Circuit* (night city loop with a hill crest, a hex tunnel, grandstands and neon trees) and *Skyline Loop* (a dusk figure-eight over the water with a suspension bridge and a crossover).
- **Classes:** Rookie, Pro and Elite set AI pace and how often rivals use items.
- **Driving:** drift to charge a three-stage boost, rocket start on the green light, boost pads, and jumps off crests with a BIG AIR boost on long hangs.
- **Items:** Turbo, Pulse (hits the kart ahead), Shield and Mine.
- Best lap is saved per track.

| Key | Action |
| --- | --- |
| W/S or ↑/↓ | Drive / brake |
| A/D or ←/→ | Steer |
| Space or Shift | Drift |
| E | Use item |
| Esc | Pause (restart, change track) |

### Gridlock: City Ops (`js/games/fps.js`, maps in `js/games/fps-maps.js`)

First-person wave shooter. Hold the plaza while drones route in through the streets.

- **Maps:** *Sector 7* (night downtown with storefronts, neon signs, plaza screens, a monorail, parked hover cars and steam vents) and *Dockyard* (container stacks, moving gantry cranes, a moored freighter).
- **Weapons:** Arc Rifle (automatic) and Rail Lance (slow, heavy, pierces every drone in a line), plus up to three grenades.
- **Drones:** Scout, Sentinel, Darter (kamikaze), Heavy, and a **Warden** boss every fifth wave that calls in darters.
- Hit the glowing eye for double damage. Quick kills build a combo multiplier up to x5. Best score is saved per map.

| Key | Action |
| --- | --- |
| Mouse (click to capture) | Look |
| Click | Fire |
| W A S D, Shift, Space | Move, sprint, jump |
| 1 / 2 / Q / mouse wheel | Arc Rifle / Rail Lance |
| G or right-click | Throw grenade |
| R | Reload |
| Arrow keys | Look without the mouse |
| Esc | Pause (restart, change map) |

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
js/games/kart*.js   kart race + track builder
js/games/fps*.js    shooter + map builder
js/kart-model.js    the KX-7 kart (garage + race)
js/store.js         localStorage saves
js/sfx.js           synthesized sound effects (Web Audio)
```

The online count, lobby players, chat chatter and season board rivals are simulated. There's no backend yet.

## Deploy

**Render:** New → Blueprint → pick this repo. `render.yaml` sets it up as a free static site with no build step.

**Railway:** New Project → Deploy from GitHub repo → pick this repo. Railway detects `package.json` and runs `npm start` (the `serve` static server on `$PORT`). Then open Settings → Networking → Generate Domain.
