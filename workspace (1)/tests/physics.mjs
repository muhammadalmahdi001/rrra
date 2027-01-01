// Agent 2 checks: suspension, acceleration, braking, jumps, stunts, frame rate and AI on ramps.
import assert from 'node:assert';
import '../public/src/feel/handling.js';
import { VEHICLES, TRACKS, WEATHER } from '../shared/catalog.js';
import { getEffectiveSpec } from '../shared/logic.js';
import { VehiclePhysics } from '../public/src/physics/VehiclePhysics.js';
import { TrackGeometry } from '../public/src/race/TrackGeometry.js';
import { buildExtras } from '../public/src/race/trackExtras.js';
import { buildRacingLine } from '../public/src/ai/RaceLine.js';
import { RaceSimulation } from '../public/src/race/RaceSimulation.js';
import { normalizeRaceConfig, buildSimulationOptions } from '../public/src/race/RaceSetup.js';

const DT = 1 / 120;
const drive = (car, seconds, input, each) => {
  for (let t = 0; t < seconds; t += DT) { car.step(DT, input, {}); if (each?.(t) === false) return t; }
  return seconds;
};

// Suspension settles, and dives under braking.
const car = new VehiclePhysics(getEffectiveSpec('falcon_gt', {}));
car.body.heave = -0.08; car.body.roll = 0.05;
drive(car, 3, {});
assert(Math.abs(car.body.heave) < 0.003 && Math.abs(car.roll) < 0.003, 'suspension did not settle');

for (const v of VEHICLES) {
  const c = new VehiclePhysics(getEffectiveSpec(v.id, {}));
  const t100 = drive(c, 12, { throttle: 1 }, () => c.speedKph < 100);
  assert(t100 > 1 && t100 < 8, `${v.id} 0-100 ${t100}`);
  const from = c.distance;
  let dived = 0;
  drive(c, 8, { brake: 1 }, () => { dived = Math.min(dived, c.pitch); return c.vLong > 0.5; });
  const stop = c.distance - from;
  assert(stop > 15 && stop < 70 && dived < -0.005, `${v.id} braking ${stop} pitch ${dived}`);
  console.log(`${v.id.padEnd(14)} 0-100 ${t100.toFixed(2)}s  100-0 ${stop.toFixed(1)}m`);
}

// Ramps on a flat straight.
const flat = (ramp) => ({
  geom: { length: 2000, spacing: 2, count: 1000, pointAtS: () => ({ y: 0 }), wrapS: (s) => ((s % 2000) + 2000) % 2000 },
  def: { ramps: [ramp] },
});
function jump(ramp, input, speed = 45) {
  const c = new VehiclePhysics(getEffectiveSpec('falcon_gt', {}));
  const track = flat(ramp);
  c.vz = speed; c.vLong = speed;
  const out = { events: [], peak: 0, car: c };
  drive(c, 5, input, () => {
    c.track = { ...track, s: 150 + c.z, lat: c.x, index: 0 };
    out.peak = Math.max(out.peak, c.y);
    out.events.push(...c.chassisEvents.splice(0));
  });
  return out;
}
const ramp = { start: 0.1, end: 0.11, height: 2, lat: 0, width: 12 };
const straight = jump(ramp, { throttle: 0.6 });
assert.deepEqual(straight.events.map((e) => e.type), ['jump', 'land']);
assert(straight.peak > 1.5 && !straight.car.airborne && straight.car.y < 0.05, 'jump/landing');
console.log('jump: peak', straight.peak.toFixed(2), 'm, impact', straight.events[1].impact.toFixed(1), 'm/s');
const spin = jump(ramp, { throttle: 0.6, handbrake: true, steer: 0.05 });
assert(spin.events.some((e) => e.kind === 'flatSpin'), 'flat spin');
const roll = jump({ ...ramp, lat: -1.5, width: 3 }, { throttle: 0.6 });
assert(roll.events.some((e) => e.kind === 'barrelRoll'), 'barrel roll ' + JSON.stringify(roll.events));

// A banked, elevated road using world heights (as TrackGeometry.surfaceY does): no false jumps.
{
  const c = new VehiclePhysics(getEffectiveSpec('falcon_gt', {}));
  const geom = { ...flat(ramp).geom, pointAtS: () => ({ y: 30 }), bankAt: () => 0.3, surfaceY: (i, lat) => 30 - lat * Math.tan(0.3) };
  c.vz = 40; c.vLong = 40;
  drive(c, 2, { throttle: 0.5 }, () => { c.track = { geom, def: {}, s: c.z, lat: 3, index: 0 }; });
  assert(!c.airborne && !c.chassisEvents.length, 'banking caused a jump');
  assert(Math.abs(c.y + 3 * Math.tan(0.3)) < 0.01 && Math.abs(c.roll - 0.3) < 0.02, `bank y=${c.y} roll=${c.roll}`);
}

// The real tracks: cars stay on the visible road, hills included, and land their jumps.
for (const def of TRACKS) {
  const trackDef = { ...def };
  const geom = new TrackGeometry(trackDef);
  Object.assign(trackDef, buildExtras(geom));
  const config = normalizeRaceConfig({ trackId: def.id, mode: 'race', difficulty: 'pro', vehicleId: 'falcon_gt', weather: def.weather[0], seed: 1 });
  const sim = new RaceSimulation({ ...buildSimulationOptions(config, { upgrades: {}, color: '#fff' }), trackDef, geom, line: buildRacingLine(geom), mode: 'race', laps: 3, weather: WEATHER[config.weather], seed: 1 });
  sim.start();
  let jumps = 0, bad = 0, low = 0, high = 0;
  for (let t = 0; t < 120; t += DT) {
    sim.step(DT);
    for (const e of sim.drainEvents()) { if (e.type === 'jump') jumps++; if (e.type === 'land' && e.bad) bad++; }
    for (const r of sim.racers) { low = Math.min(low, r.car.y); high = Math.max(high, r.car.y); }
  }
  assert(low > -0.5 && high < 5, `${def.id}: car height ${low.toFixed(1)} to ${high.toFixed(1)} m from the road`);
  assert(bad <= Math.max(2, jumps * 0.15), `${def.id}: ${bad} bad landings in ${jumps} jumps`);
  console.log(`${def.id.padEnd(10)} real track: jumps=${jumps} bad=${bad} y=${low.toFixed(1)}..${high.toFixed(1)}`);
}

// Same result however the frames arrive, using the game's fixed 1/120 s step.
const positions = [30, 60, 144].map((fps) => {
  const c = new VehiclePhysics(getEffectiveSpec('falcon_gt', {}));
  let acc = 0, steps = 0;
  while (steps < 600) {
    acc += 1 / fps;
    while (acc >= DT - 1e-9 && steps < 600) { c.step(DT, { throttle: 1, steer: 0.2 }); acc -= DT; steps++; }
  }
  return `${c.x},${c.z},${c.pitch}`;
});
assert.equal(new Set(positions).size, 1, 'frame rate changed the result');

// AI field over two ramps on every track.
for (const def of TRACKS) {
  const trackDef = { ...def, ramps: [0.18, 0.62].map((start) => ({ start, end: start + 10 / 2000, height: 1.1, lat: 0, width: def.width })) };
  const config = normalizeRaceConfig({ trackId: def.id, mode: 'race', difficulty: 'pro', vehicleId: 'falcon_gt', weather: def.weather[0], seed: 4242 });
  const geom = new TrackGeometry(trackDef);
  const opts = buildSimulationOptions(config, { upgrades: {}, color: '#fff' });
  const sim = new RaceSimulation({ ...opts, trackDef, geom, line: buildRacingLine(geom), mode: 'race', laps: 3, weather: WEATHER[config.weather], seed: 4242 });
  sim.start();
  let jumps = 0, bad = 0, walls = 0;
  for (let t = 0; t < 90; t += DT) {
    sim.step(DT);
    for (const e of sim.drainEvents()) {
      if (e.isPlayer) continue;
      if (e.type === 'jump') jumps++;
      if (e.type === 'land' && e.bad) bad++;
      if (e.type === 'wallHit') walls++;
    }
  }
  console.log(`${def.id.padEnd(10)} AI jumps=${jumps} badLandings=${bad} wallHits=${walls}`);
  assert(jumps > 0, 'AI never jumped');
}
console.log('physics OK');
