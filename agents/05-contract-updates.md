# Contract updates from agent 1

- Stunt events are `emit('stunt', { kind, isPlayer })`. Do not pass `type`: it overwrites the event name. The same applies to `car.stunt`: use `{ kind, progress }`.
- Events for the player must carry `isPlayer: true` or `racerId: 'player'`.
- `jump`, `land {impact}` (downward m/s), `stunt {kind}` and `smash` already show popups and score.
- Quality flags on `pipeline.quality`: `ao`, `motionBlur`, `wetReflections`, `maxParticles`, `smashables` (0-1), `lodDistance` (metres). Honour them in your effects.
- Step 0: run `node tools/bake-patches.mjs` in `workspace (1)/`, then commit and push. Until that is on the branch, do not edit the 8 files listed in the README.
