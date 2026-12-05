# starward-cartographer

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/forzagege17-glitch/starward-cartographer/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/forzagege17-glitch/starward-cartographer/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

Starward Cartographer is a complete space exploration game: pilot a lone survey ship across a procedurally generated sector of 14 star systems, warp along fuel-priced lanes, scan and land on planets for fuel, ore, survey data and precursor relics, sell your finds at stations, upgrade your ship, and recover the three beacon shards before the survey window closes.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in a desktop browser
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=5erhmtem&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>

## The game

You are the lone surveyor of the Veiled Reach, a forgotten sector of 14 star systems joined by warp lanes. Your charter: **chart every system and recover the three beacon shards** buried at anomaly sites — before the survey window (the day limit) closes, without running your tanks dry or breaking your hull.

Every expedition is generated from a seed (shown in the HUD; pass `?seed=` in the URL to replay a sector). The same seed always builds the same sector: same systems, lanes, planets, stations and shard sites.

### The loop

1. **Plot a course on the star map.** Lanes between neighbouring systems show their fuel cost. Warping burns fuel and takes days, so the route itself is the first decision: detour for a fuel-rich planet, or push deeper on reserves?
2. **Enter a system and survey its planets.** Scan a planet (2 fuel) to reveal its fuel deposits, ore seams, survey data, relics, landing hazards — and, sometimes, an anomalous beacon signal. Land (1 day) to collect everything it holds.
3. **Sell and refit at stations.** Four systems host stations: refuel, repair hull, sell ore/data/relics for credits, and install upgrades — Auxiliary Tank (+40 max fuel), Deep Scanner (reads planet richness from the map; Mk 2 marks shard systems), Storm Plating (halves ion-storm damage), Expanded Hold (+12 ore).
4. **Recover the shards.** Three planets hide beacon shards under anomalous signals. Scan to find the signal, land to dig the shard out.
5. **Survive deep space.** Warp arrivals can trigger ion storms (hull damage), pirate ambushes (pay, flee, or fight), and derelict hulks (board for salvage, or leave them drifting).

### Win and lose

- **Win:** all 14 systems charted and all 3 beacon shards recovered. The end screen scores systems charted, discoveries, shards, credits remaining and days to spare.
- **Lose:** hull reaches 0, you are stranded with dry tanks and no way to refuel where you sit, or the day limit passes with the chart unfinished.

### Difficulty

| Difficulty | Day limit | Starting fuel | Starting credits | Event rate |
| --- | ---: | ---: | ---: | ---: |
| Relaxed | 84 | 90 | 120 | 22% |
| Standard | 64 | 70 | 90 | 32% |
| Hard | 50 | 55 | 70 | 42% |

### Controls

| Input | Action |
| --- | --- |
| Mouse click | Select a system or planet; press buttons; double-purpose: click a selected neighbour again to warp |
| Mouse hover | Highlight systems, planets and buttons |
| WASD / Arrow keys | Move the selection between systems (map) or planets (system view) |
| Enter | Warp to the selected system, enter the current system, or land on the selected planet |
| Space | Scan the selected planet |
| Tab | Cycle to the next system or planet |
| Esc | Pause / resume |
| H | Help overlay |
| M | Mute / unmute sound |

### Resources

| Resource | Gained by | Spent on |
| --- | --- | --- |
| Fuel | Landing on fuel deposits; station refuelling (2 credits/unit) | Warps (lane distance), planet scans (2 each) |
| Hull | Station repairs (3 credits/point) | Lost to ion storms, pirate fire, rough landings, derelict traps |
| Credits | Selling ore (14), survey data (2), relics (90) at stations; pirate salvage | Fuel, repairs, upgrades, pirate tolls |
| Survey data | Scanning and landing | Sold for credits; counts toward discoveries |
| Ore | Landing on ore seams; derelict salvage | Sold for credits (hold capacity 12, upgradeable) |
| Beacon shards | Landing on anomaly planets | 3 required to win |

## How it is built

- **Static and offline.** `game/` is plain files with no build step and no network request: `game/index.html` plus ES modules under `game/src/`. No libraries, no external assets — every star, planet, ship and sound is procedural.
- **Canvas 2D rendering.** Three parallax star layers, nebula washes, glowing stars with planet pips, warp lanes priced in fuel, orbiting planets with type-specific surfaces (gas-giant bands and rings, verdant continents, frozen caps, barren craters), a vector survey ship with engine trail and particle bursts, scan pulses and anomaly rings.
- **Seeded world generation.** A mulberry32 RNG (`game/src/random.js`) drives `generateStarMap` (`game/src/world.js`): system scatter with minimum separation, a Prim spanning tree plus shortcut lanes so every system is reachable, 2–5 planets per system across 7 planet types, 4 stations, and 3 beacon shards placed at far anomaly sites.
- **Rules as pure functions.** `game/src/state.js` holds the expedition rules (warp quotes, scan/land, station economy, upgrades, win/lose checks, scoring) as functions over a plain state object, so the Node test suite exercises the exact code the browser runs. `game/src/events.js` rolls and resolves storms, pirates and derelicts.
- **Synthesized sound.** `game/src/audio.js` builds every effect from WebAudio oscillators (scan ping, warp hum, pickup chime, shard fanfare, alarm, ambient drone). The context is created only after the first user gesture; M mutes.
- **Screenshot scenes.** `?scene=cover|scan|station|victory&seed=...` stages each screenshot by playing the real rules forward with the autopilot in `game/src/shots.js` (lane routing, station service, surveying) — the frames in `screenshots/` are headless-Chrome renders of those states, never edited.
- **Hand-in.** `main.ts` copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with the kit's `buildDossier` (`vendor/makefun-game.ts`, unchanged).

### Source layout

| File | Job |
| --- | --- |
| `game/index.html` | Page shell: canvas, status line, module entry |
| `game/src/main.js` | Boot, game loop, warp/scan animation, view wiring |
| `game/src/world.js` | Sector generation: systems, lanes, planets, shards, stations |
| `game/src/state.js` | Expedition rules: resources, actions, upgrades, scoring |
| `game/src/events.js` | Ion storms, pirate ambushes, derelict salvage |
| `game/src/render.js` | Starfield, star map, system view, ship, planets, particles |
| `game/src/ui.js` | HUD, discovery log, panels, buttons, overlays, score screen |
| `game/src/input.js` | Mouse picking and keyboard intents |
| `game/src/audio.js` | WebAudio synthesized effects and ambience |
| `game/src/random.js` | Seeded mulberry32 RNG and stream forking |
| `game/src/shots.js` | Autopilot that stages the screenshot scenes |

## Validation

- **Logic tests** (`node --test tests/logic.test.mjs`, 11 tests, all passing): world-generation determinism per seed; 14 systems / 3 shards / full lane connectivity; warp fuel and day math; warp refusal without lane or fuel; scan-then-land collects yields exactly once; station sell/refuel/upgrade economy; win requires 14 systems + 3 shards; hull/time/stranded lose conditions; event resolution; and a full autopilot expedition that **wins** on the default seed (Relaxed day 55/84, Standard day 55/64).
- **Gate checks:** `MAKEFUN_OUTPUT_DIR=out node main.ts` writes `game/`, `screenshots/` and `dossier.json` cleanly; kit `grade-local` passes the game_files, references, screenshots and dossier_matches rows; kit `check` passes after a kit refresh.
- **Screenshots:** four 1280×720 renders (`1-cover` star map mid-expedition with warp plotted, `2-scan` anomaly planet mid-scan, `3-station` docked with cargo to sell, `4-victory` completed chart and final score), each under the 256 KiB cap, visually inspected.

## License

MIT — see `LICENSE`.
