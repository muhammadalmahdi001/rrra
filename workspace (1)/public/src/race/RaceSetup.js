// APEX VELOCITY — Race configuration & AI roster generation (pure JS, shared with tests).
import {
  VEHICLES, VEHICLE_BY_ID, DIFFICULTIES, WEATHER, RACE_MODES, GAME, TRACK_BY_ID,
} from '../../../shared/catalog.js';
import { getEffectiveSpec, computePR, clamp, AI_DRIVERS } from '../../../shared/logic.js';

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Build a balanced AI roster around the player's performance rating.
 * Difficulty scales the target PR relative to the player, and each rival gets a slightly
 * different car, tune, personality and skill level.
 */
export function buildAiEntries({ playerVehicleId, playerPR, difficulty = 'pro', count = GAME.aiOpponents, seed = 12345, trackDifficulty = 1 }) {
  const rng = makeRng(seed);
  const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.pro;
  const entries = [];
  const usedNames = new Set();
  // Pre-compute upgrade table for all vehicles
  const table = VEHICLES.map((v) => {
    const rows = [];
    for (let lvl = 0; lvl <= 5; lvl++) {
      const ups = { engine: lvl, turbo: lvl, gearbox: lvl, tires: lvl, brakes: lvl, chassis: lvl };
      rows.push({ lvl, ups, pr: computePR(v.id, ups) });
    }
    return { v, rows };
  });
  for (let i = 0; i < count; i++) {
    // Front-row cars are marginally stronger; add a little random form.
    const rowForm = 1.012 - i * 0.004;
    const jitter = 1 + (rng() - 0.5) * 0.035;
    const targetPR = playerPR * diff.ai * rowForm * jitter;
    // Score candidates: closeness to target (cars above target are penalised), plus variety.
    const cands = [];
    for (const { v, rows } of table) {
      for (const row of rows) {
        if (row.pr > targetPR + 22) continue;
        const dist = Math.abs(row.pr - targetPR)
          + (row.pr > targetPR ? (row.pr - targetPR) * 0.8 : 0)
          + rng() * 9 + (v.price > 900000 && targetPR < 560 ? 60 : 0);
        cands.push({ v, ...row, dist });
      }
    }
    cands.sort((a, b) => a.dist - b.dist);
    let pick;
    if (cands.length === 0) {
      // Fallback: the closest car in the game; its pace is tempered via the skill scale below.
      let best = null;
      for (const { v, rows } of table) for (const row of rows) {
        const dist = Math.abs(row.pr - targetPR);
        if (!best || dist < best.dist) best = { v, ...row, dist };
      }
      pick = best;
    } else {
      const r = rng();
      const idx = r < 0.58 ? 0 : r < 0.84 ? Math.min(1, cands.length - 1) : Math.min(2, cands.length - 1);
      pick = cands[idx];
    }
    if (!pick) continue;
    const v = pick.v;
    // Pick a unique driver name
    let driver = null;
    for (let tries = 0; tries < 30; tries++) {
      const d = AI_DRIVERS[Math.floor(rng() * AI_DRIVERS.length)];
      if (!usedNames.has(d.name)) { driver = d; break; }
    }
    if (!driver) driver = AI_DRIVERS[i % AI_DRIVERS.length];
    usedNames.add(driver.name);
    const spec = getEffectiveSpec(v.id, pick.ups);
    const color = v.palettes[Math.floor(rng() * v.palettes.length)] || v.paint;
    const finishRoll = rng();
    const finish = finishRoll < 0.5 ? 'metallic' : finishRoll < 0.8 ? 'gloss' : finishRoll < 0.93 ? 'matte' : 'chrome';
    const skillBase = 0.965 + rng() * 0.035 + (difficulty === 'legend' ? 0.015 : difficulty === 'rookie' ? -0.02 : 0);
    // If the closest available car is stronger than the difficulty target, temper the AI's pace.
    const prRatio = targetPR / Math.max(1, pick.pr);
    const skillScale = prRatio < 1 ? Math.max(0.66, Math.pow(prRatio, 1.35)) : 1;
    entries.push({
      name: driver.name + ' #' + (7 + i * 3 + Math.floor(rng() * 3)),
      shortName: driver.name,
      personality: driver.personality,
      vehicleId: v.id,
      vehicleName: v.name,
      category: v.category,
      upgrades: pick.ups,
      pr: pick.pr,
      spec,
      color,
      finish,
      rimColor: rng() < 0.5 ? '#c0c7d0' : '#2b2d42',
      caliperColor: rng() < 0.5 ? '#ff3b30' : '#ffb703',
      stripes: rng() < 0.3,
      skill: clamp(skillBase * skillScale, 0.62, 1.025),
      seed: seed + i * 97 + 13,
    });
  }
  return entries;
}

/** Sanitise a race configuration from the UI into a complete, valid config. */
export function normalizeRaceConfig(cfg = {}) {
  const trackDef = TRACK_BY_ID[cfg.trackId] || TRACK_BY_ID.meridian;
  const modeDef = RACE_MODES[cfg.mode] ? cfg.mode : 'race';
  const mode = modeDef;
  const node = RACE_MODES[mode];
  const difficulty = DIFFICULTIES[cfg.difficulty] ? cfg.difficulty : 'pro';
  const weatherId = trackDef.weather.includes(cfg.weather) ? cfg.weather : trackDef.weather[0];
  const vehicleId = VEHICLE_BY_ID[cfg.vehicleId] ? cfg.vehicleId : GAME.starterVehicle;
  const opponents = (mode === 'time_trial' || mode === 'free_drive') ? 0 : clamp(cfg.opponents != null ? cfg.opponents : GAME.aiOpponents, 1, 11);
  let laps;
  if (mode === 'free_drive') laps = 0;
  else if (mode === 'knockout') laps = (cfg.laps != null && node.lockLaps === false) ? cfg.laps : (opponents + 1);
  else if (node.laps) laps = clamp(Math.floor(cfg.laps != null ? cfg.laps : node.defaultLaps), node.minLaps, node.maxLaps);
  else laps = 0;
  return {
    trackId: trackDef.id, mode, laps, difficulty, weather: weatherId, vehicleId,
    opponents, eventId: cfg.eventId || null, upgrades: cfg.upgrades || {},
    seed: cfg.seed != null ? cfg.seed : Math.floor(Math.random() * 1e9),
  };
}

/** Build full RaceSimulation options from a normalised config + player's car setup. */
export function buildSimulationOptions(config, { playerName = 'You', upgrades = {}, color, finish, rimColor, caliperColor, stripes } = {}) {
  const trackDef = TRACK_BY_ID[config.trackId];
  const spec = getEffectiveSpec(config.vehicleId, upgrades);
  const pr = computePR(config.vehicleId, upgrades);
  const weather = WEATHER[config.weather] || WEATHER.clear;
  const opponents = config.opponents != null ? config.opponents : GAME.aiOpponents;
  const aiEntries = (config.mode === 'time_trial' || config.mode === 'free_drive') ? [] :
    buildAiEntries({
      playerVehicleId: config.vehicleId, playerPR: pr, difficulty: config.difficulty,
      count: opponents, seed: config.seed || 1, trackDifficulty: trackDef.difficulty,
    });
  return {
    trackDef, weather, mode: config.mode, laps: config.laps, difficulty: config.difficulty,
    eventId: config.eventId, playerVehicleId: config.vehicleId, playerSpec: spec, playerPR: pr,
    playerName, playerColor: color || VEHICLE_BY_ID[config.vehicleId].paint,
    playerFinish: finish || 'metallic', playerRimColor: rimColor || '#c0c7d0',
    playerCaliperColor: caliperColor || '#ff3b30', playerStripes: stripes != null ? stripes : false,
    aiEntries, seed: config.seed || 1,
  };
}
