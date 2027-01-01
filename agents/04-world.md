# Agent 4: tracks, camera and audio

Read `00-README.md` first. Branch `agent4/world`. Wait for step 0 before editing patched files.

## Build, in order
1. `TrackGeometry`: `heightAt`, `bankAt`, `surfaceAt`, ramps. Push this first, agent 2 depends on it.
2. Add ramps, banked corners and elevation to all 6 tracks, and at least one bridge and one tunnel where it suits the place.
3. Distinct scenery per track, instanced, with distance LOD and animated foliage.
4. Destructible roadside objects (cones, signs, fences) with Rapier debris and `smash` events.
5. Alternative route or shortcut on at least 2 tracks. This touches progress tracking and AI: agree the data shape with agents 1 and 2 before building.
6. Cameras: cockpit and cinematic replay; lag in sharp turns, jump framing, collision reaction, overtake framing.
7. Audio: road surface, tunnel reverb, ambience per track, landing and smash sounds. Keep engine pitch tied to RPM.

## Done when
Every track finishes in `race-sim.mjs`, no scenery blocks the road, and each camera can be selected in game without clipping.
