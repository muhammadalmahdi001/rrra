# Agent 3: graphics, cars and effects

Read `00-README.md` first. Branch `agent3/graphics`. Wait for step 0 before editing patched files.

## Build, in order
1. HDR environment lighting per track and time of day (CC0 files only, record the source).
2. Car materials: metallic paint with clearcoat, tinted transmissive glass, visible mirrors and spoiler.
3. Headlights that light the road, brake lights tied to brake input.
4. Ambient occlusion (`GTAOPass`), motion blur, restrained bloom and lens effects.
5. Wet road reflections in rain and storm.
6. Wheels follow `car.wheels` (spin, steer, compression); body follows pitch and roll.
7. Particles by surface: dust, tyre smoke, water spray, sparks, landing burst. Pool them.
8. LOD for opponent cars, texture compression.

## Done when
Each effect is visibly switchable per quality preset (tell agent 1 the setting names), there are before/after screenshots in the PR, and High holds a playable frame rate on the machine you tested (state which).
