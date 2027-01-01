# Agent 1: lead, integration, UI, QA

Read `00-README.md` first.

## Step 0 (blocks agents 3 and 4 on patched files)
1. Run `node patch.mjs`, commit the 8 patched source files.
2. Reduce `patch.mjs` to its last line, `await import('./fetch-car.mjs');`.
3. Do not commit `public/models/` or `node_modules/`. Confirm a clean clone still builds and starts.

## Then
- Merge PRs in this order: tracks data, physics, graphics, camera/audio. Rerun tests after each.
- Wire new events and car state through `main.js`.
- Low / Medium / High / Ultra: make each preset in `config.js` switch the new effects.
- HUD: airtime, stunt names, nitro gained. Settings: camera list, motion blur toggle.
- Server: check `/api/race/finish` validation still accepts times with jumps and shortcuts.
- Performance: record FPS per preset on a desktop browser.

## Done when
All 12 checks have a recorded result: acceleration, braking, steering, drifting, nitro, suspension, collisions, airborne, landing, camera, performance, presets. Android build passes. Then merge to `main`.
