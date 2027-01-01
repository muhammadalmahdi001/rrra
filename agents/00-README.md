# SKIDDDR realism upgrade: shared rules

Goal: arcade-racing realism in the spirit of Asphalt 8, with original assets only. No Gameloft art, audio, tracks or names, and no real car brands.

The game is in `workspace (1)/`. Work from `upgrade/realism`, not `main`.

| Agent | Role | Branch | Brief |
|---|---|---|---|
| 1 | Lead: foundation, integration, UI, QA | `agent1/integration` | `01-lead.md` |
| 2 | Vehicle physics and arcade mechanics | `agent2/physics` | `02-physics.md` |
| 3 | Graphics, cars and effects | `agent3/graphics` | `03-graphics.md` |
| 4 | Tracks, camera and audio | `agent4/world` | `04-world.md` |

Open pull requests into `upgrade/realism`. Only agent 1 merges, and only agent 1 merges to `main`.

## What already exists (extend it, do not rewrite it)
- Fixed 1/120 s physics step, power curve, automatic gearbox, drifting, nitro, damage.
- PBR car model (Khronos Car Concept, CC BY 4.0, keep the credit), bloom, speed blur, shadows, rain, snow, tunnels.
- Chase, close, hood and bumper cameras. Synthesised engine, tyre, wind and nitro audio.

## Missing
Suspension, airborne movement, ramps, banked corners, alternative routes, destructible objects, stunts, ambient occlusion, cockpit and replay cameras, graphics settings that cover the new effects.

## Build trap: `patch.mjs`
`patch.mjs` rewrites 8 source files at build time by exact string match, and throws if the text has changed: `main.js`, `ui/dom.js`, `ui/Hud.js`, `engine/TrackBuilder.js`, `engine/CameraController.js`, `engine/CarModel.js`, `engine/VehicleVisual.js`, `engine/Showroom.js`. It also downloads the car models.
**Nobody edits those 8 files until agent 1 has merged step 0.**

## File ownership (do not edit another agent's files; ask for a change in your PR)
- Agent 1: `main.js`, `config.js`, `ui/`, `input/`, `state/`, `css/`, `index.html`, `feel/effects.js`, `feel/index.js`, `server*`, `shared/logic.js`, `patch.mjs`, `package.json`, `android/`
- Agent 2: `physics/`, `race/RaceSimulation.js`, `race/RaceSetup.js`, `ai/`, `feel/handling.js`, `tests/`, the vehicle entries in `shared/catalog.js`
- Agent 3: `engine/Renderer.js`, `Environment.js`, `CarModel.js`, `ModelCar.js`, `VehicleVisual.js`, `Showroom.js`, `Particles.js`, `textures/`, `models/`
- Agent 4: `engine/TrackBuilder.js`, `CameraController.js`, `Debris.js`, `race/TrackGeometry.js`, `audio/`, the track entries in `shared/catalog.js`

Paths are under `public/src/` or `public/` unless they start with `server`, `shared`, `tests` or `android`.

## Interface contract (agree changes with agent 1)
Car state written by agent 2, read by agents 3 and 4:
`car.y`, `car.vy`, `car.pitch`, `car.roll`, `car.airborne`, `car.wheels[4] = {compression, spin, contact, surface}` (order FL, FR, RL, RR), `car.stunt = null | {type, progress}`.

Track data written by agent 4, read by agent 2:
`trackDef.ramps = [{start, end, height, lat, width}]` (start/end are lap fractions, like `tunnels`), `geom.heightAt(i, lat)`, `geom.bankAt(i)` (radians), `geom.surfaceAt(i, lat)`.

Simulation events: `jump`, `land` {impact}, `stunt` {type}, `smash` {id, position}.

Until the other side lands, use safe defaults (0, false, null, empty list).

## Rules for everyone
- A feature counts only when it changes real behaviour. No dead buttons, no fake effects.
- Keep saves, progression, SQLite persistence and controls working.
- The browser build has no bundler: ES modules and vendored Three.js only.
- `physics/`, `race/`, `ai/` and `shared/` must keep running in Node without a DOM.
- Before every PR run `node tests/race-sim.mjs`, `node tests/ai-sim.mjs`, `node tests/smoke-api.mjs`. Baseline at bec415f: 6/6 tracks OK, AI zero wall hits, API 71/71.
- `tests/e2e.mjs` is listed in `package.json` but does not exist, so check visuals by playing in a browser and say what you could not check.
