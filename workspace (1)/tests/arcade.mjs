// Agent 2 checks: boost levels, per-car handling, takedowns, slipstream and recovery.
import assert from 'node:assert';
import '../public/src/feel/handling.js';
import { TRACKS, WEATHER } from '../shared/catalog.js';
import { getEffectiveSpec } from '../shared/logic.js';
import { VehiclePhysics } from '../public/src/physics/VehiclePhysics.js';
import { handlingTraits } from '../public/src/physics/axles.js';
import { TrackGeometry } from '../public/src/race/TrackGeometry.js';
import { buildRacingLine } from '../public/src/ai/RaceLine.js';
import { RaceSimulation } from '../public/src/race/RaceSimulation.js';
import { normalizeRaceConfig, buildSimulationOptions } from '../public/src/race/RaceSetup.js';

const DT = 1 / 120;
const car = (nitro = 100) => {
  const c = new VehiclePhysics(getEffectiveSpec('falcon_gt', {}));
  c.reset({ x: 0, z: 0, yaw: 0, nitro });
  c.vz = 40; c.vLong = 40;
  return c;
};
const run = (c, seconds, input) => { for (let i = 0; i < Math.round(seconds / DT); i++) c.step(DT, input, {}); };

// Boost levels.
const normal = car(); run(normal, 1.5, { throttle: 1, nitro: true });
assert.equal(normal.boostLevel, 1);
const perfect = car(); run(perfect, 0.6, { throttle: 1, nitro: true }); run(perfect, 0.1, { throttle: 1 }); run(perfect, 0.8, { throttle: 1, nitro: true });
assert.equal(perfect.boostLevel, 2, 'perfect');
assert(perfect.speed > normal.speed && perfect.nitro > normal.nitro, 'perfect is no better');
const surge = car(); run(surge, 0.05, { nitro: true, throttle: 1 }); run(surge, 0.1, { throttle: 1 }); run(surge, 0.05, { nitro: true, throttle: 1 }); run(surge, 1.3, {});
assert.equal(surge.boostLevel, 3, 'surge');
assert(surge.speed > perfect.speed, 'surge is no faster');
const low = car(40); run(low, 0.05, { nitro: true, throttle: 1 }); run(low, 0.1, {}); run(low, 0.2, { nitro: true, throttle: 1 });
assert(low.boostLevel < 3, 'surge without a full tank');

// Cars differ.
const rwd = handlingTraits(getEffectiveSpec('falcon_gt', {})), awd = handlingTraits(getEffectiveSpec('sovereign_s', {}));
assert(rwd.oversteer > awd.oversteer && awd.understeer > rwd.understeer && awd.exitDrive > 0);

// A small field on a real track.
const def = TRACKS[0];
const config = normalizeRaceConfig({ trackId: def.id, mode: 'race', difficulty: 'pro', vehicleId: 'falcon_gt', weather: 'clear', seed: 7 });
const geom = new TrackGeometry(def);
const sim = new RaceSimulation({ ...buildSimulationOptions(config, { upgrades: {}, color: '#fff' }), geom, line: buildRacingLine(geom), mode: 'race', laps: 3, weather: WEATHER.clear, seed: 7 });
sim.start(); sim.step(DT); sim.drainEvents();
const me = sim.player, rival = sim.racers.find((r) => !r.isPlayer);

me.car.boostLevel = 2;
sim.emit('carHit', { a: me.id, b: rival.id, strength: 8 });
assert(rival.car.wrecked > 0, 'no takedown');
assert(sim.drainEvents().some((e) => e.type === 'takedown' && e.isPlayer));
for (let i = 0; i < 260; i++) sim.step(DT);
assert(rival.car.wrecked === 0 && rival.car.ghost > 0, 'no recovery');
assert(sim.drainEvents().some((e) => e.type === 'respawn' && e.racerId === rival.id));
me.car.boostLevel = 2;
sim.emit('carHit', { a: me.id, b: rival.id, strength: 8 });
assert.equal(rival.car.wrecked, 0, 'hit while protected');

// Whole field: every mechanic together, all tracks.
for (const t of TRACKS) {
  const c = normalizeRaceConfig({ trackId: t.id, mode: 'race', difficulty: 'elite', vehicleId: 'falcon_gt', weather: t.weather[0], seed: 4242 });
  const g = new TrackGeometry(t);
  const s = new RaceSimulation({ ...buildSimulationOptions(c, { upgrades: {}, color: '#fff' }), geom: g, line: buildRacingLine(g), mode: 'race', laps: 3, weather: WEATHER[c.weather], seed: 4242 });
  s.start();
  const n = {};
  for (let i = 0; i < 120 / DT; i++) {
    s.step(DT);
    for (const e of s.drainEvents()) n[e.type === 'boost' ? 'boost' + e.level : e.type] = (n[e.type === 'boost' ? 'boost' + e.level : e.type] || 0) + 1;
    for (const r of s.racers) assert(Number.isFinite(r.car.x + r.car.z + r.car.vx + r.car.yaw), 'bad state');
  }
  assert(n.slipstream > 0, 'no slipstream');
  console.log(`${t.id.padEnd(10)} takedowns=${n.takedown || 0} slipstreams=${n.slipstream || 0} perfect=${n.boost2 || 0} walls=${n.wallHit || 0}`);
}
console.log('arcade OK');
