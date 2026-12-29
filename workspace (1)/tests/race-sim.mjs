// Full-field simulation tests: verifies laps, AI competitiveness and race modes.
import { TRACKS, VEHICLE_BY_ID, WEATHER, RACE_MODES } from '../shared/catalog.js';
import { getEffectiveSpec, computePR } from '../shared/logic.js';
import { TrackGeometry } from '../public/src/race/TrackGeometry.js';
import { buildRacingLine, buildSpeedProfile } from '../public/src/ai/RaceLine.js';
import { RaceSimulation } from '../public/src/race/RaceSimulation.js';
import { AiDriver } from '../public/src/ai/AiDriver.js';
import { normalizeRaceConfig, buildSimulationOptions, buildAiEntries } from '../public/src/race/RaceSetup.js';

const which = process.argv[2] || 'all';
const modeArg = process.argv[3] || 'race';
const diffArg = process.argv[4] || 'pro';
const trackDefs = TRACKS.filter((t) => which === 'all' || t.id === which);
let failures = 0;
for (const trackDef of trackDefs) {
  const config = normalizeRaceConfig({ trackId: trackDef.id, mode: modeArg, difficulty: diffArg, vehicleId: 'falcon_gt', weather: trackDef.weather[0], laps: modeArg === 'knockout' ? 8 : undefined, seed: 4242 });
  const upgrades = { engine: 1, turbo: 1, gearbox: 1, tires: 1 };
  const geom = new TrackGeometry(trackDef);
  const line = buildRacingLine(geom);
  const weather = WEATHER[config.weather];
  const opts = buildSimulationOptions(config, { upgrades, color: '#e63946' });
  const sim = new RaceSimulation({ ...opts, geom, line, mode: config.mode, laps: config.laps, weather, seed: config.seed });
  const pilot = new AiDriver({ geom, line, profile: buildSpeedProfile(geom, line, opts.playerSpec, weather.grip), spec: opts.playerSpec, personality: 'technical', skill: 0.985, seed: 77, name: 'Pilot', topSpeedMs: opts.playerSpec.topSpeed / 3.6 });
  sim.start();
  const dt = 1 / 120;
  let t = 0; const events = { wallHits: 0, carHits: 0, laps: 0, eliminated: 0, checkpoints: 0 };
  const p = sim.player;
  let guard = 0;
  while (!sim.playerDone && t < 400) {
    const p2 = sim.player;
    if (!p2.finished && !p2.eliminated) {
      const input = pilot.update(dt, p2, sim.racers, { started: true, finalLap: p2.laps >= config.laps - 1, speedScale: 1 });
      sim.setPlayerInput(input);
    }
    sim.step(dt); t += dt; guard++;
    for (const ev of sim.drainEvents()) {
      if (ev.type === 'wallHit') events.wallHits++;
      if (ev.type === 'carHit') events.carHits++;
      if (ev.type === 'lap') events.laps++;
      if (ev.type === 'eliminated') events.eliminated++;
      if (ev.type === 'checkpoint') events.checkpoints++;
    }
    if (guard % 1200 === 0) { /* progress heartbeat */ }
  }
  sim.resolveAfterPlayer(120);
  const res = sim.buildResults();
  const aiWalls = sim.racers.filter(r => !r.isPlayer).reduce((a, r) => a + r.wallHits, 0);
  const order = sim.ranking().map(r => `${r.isPlayer ? 'YOU' : r.name.split(' ')[0]}:${r.status[0]}${r.position}`).join(' ');
  const ok = (res.status === 'finished' || modeArg === 'elimination' || modeArg === 'knockout' || modeArg === 'checkpoint') && res.position >= 1 && res.position <= res.totalRacers;
  if (!ok) failures++;
  console.log(`${trackDef.id.padEnd(10)} ${config.mode.padEnd(11)} laps=${config.laps} | you ${res.status} P${res.position}/${res.totalRacers} t=${(res.totalTimeMs/1000).toFixed(1)}s best=${res.bestLapMs}ms vmax=${res.topSpeedKph} walls=${p.wallHits} aiWalls=${aiWalls} carHits=${events.carHits} elim=${events.eliminated} ${ok ? 'OK' : 'FAIL'}`);
  console.log('   order:', order);
}
process.exit(failures ? 1 : 0);
