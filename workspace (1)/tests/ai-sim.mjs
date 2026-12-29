// Node-side physics/AI simulation check (no browser needed).
import { TRACKS, VEHICLE_BY_ID, WEATHER } from '../shared/catalog.js';
import { getEffectiveSpec } from '../shared/logic.js';
import { TrackGeometry } from '../public/src/race/TrackGeometry.js';
import { buildRacingLine, buildSpeedProfile } from '../public/src/ai/RaceLine.js';
import { RaceSimulation } from '../public/src/race/RaceSimulation.js';
import { AiDriver } from '../public/src/ai/AiDriver.js';

const args = process.argv.slice(2);
const trackFilter = args[0] || 'all';

for (const trackDef of TRACKS) {
  if (trackFilter !== 'all' && trackDef.id !== trackFilter) continue;
  const geom = new TrackGeometry(trackDef);
  const t0 = Date.now();
  const line = buildRacingLine(geom);
  const lineMs = Date.now() - t0;
  const weather = WEATHER[trackDef.weather[0]];
  const v = VEHICLE_BY_ID.falcon_gt;
  const spec = getEffectiveSpec(v.id, {});
  const profile = buildSpeedProfile(geom, line, spec, weather.grip);
  const maxP = profile.reduce((m, x) => Math.max(m, x), 0);
  const sim = new RaceSimulation({
    trackDef, geom, line, weather, mode: 'time_trial', laps: 1,
    playerVehicleId: v.id, playerSpec: spec, playerColor: v.paint,
    playerName: 'Test', aiEntries: [],
  });
  // AI autopilot for the player's car
  const pilot = new AiDriver({ geom, line, profile, spec, personality: 'technical', skill: 0.99, seed: 5, name: 'Pilot', topSpeedMs: spec.topSpeed / 3.6 });
  sim.start();
  const dt = 1 / 120;
  let simTime = 0, finishedAt = null;
  let wallHits = 0, maxSpeed = 0;
  const p = sim.player;
  while (simTime < 200 && !sim.playerDone) {
    const input = pilot.update(dt, { ...p, locIndex: p.locIndex, lateral: p.lateral, raceDist: p.raceDist, finished: p.finished, car: p.car }, [p], { started: true });
    sim.setPlayerInput(input);
    sim.step(dt);
    simTime += dt;
    maxSpeed = Math.max(maxSpeed, p.car.speedKph);
    if (p.finished) { finishedAt = sim.time; break; }
  }
  // resolve remaining
  sim.resolveAfterPlayer(30);
  const res = sim.buildResults();
  console.log(`${trackDef.id.padEnd(10)} L=${geom.length.toFixed(0)}m N=${geom.count} lineGen=${lineMs}ms maxProfile=${(maxP * 3.6).toFixed(0)}km/h | status=${res.status} pos=${res.position} time=${(res.totalTimeMs / 1000).toFixed(2)}s lap=${res.bestLapMs}ms vmax=${maxSpeed.toFixed(0)} wallHits=${p.wallHits} dmg=${p.car.damage.toFixed(0)}`);
}
