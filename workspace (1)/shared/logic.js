// APEX VELOCITY — Shared progression, tuning and reward math.
// Pure functions used by both the authoritative Node backend and the browser UI.

import {
  VEHICLES, VEHICLE_BY_ID, UPGRADE_COMPONENTS, DIFFICULTIES, WEATHER, RACE_MODES,
  EVENT_BY_ID, CAREER_EVENTS, CHAMPIONSHIPS, ACHIEVEMENTS, GAME, TRACK_BY_ID,
  TRACK_LENGTHS, FINISHES,
} from './catalog.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const roundTo = (v, step) => Math.round(v / step) * step;

// ---------------------------------------------------------------------------
// Levels & XP
// ---------------------------------------------------------------------------
export function xpToNext(level) { return 1000 + (level - 1) * 550; }
export function totalXpForLevel(level) {
  let xp = 0;
  for (let l = 1; l < level; l++) xp += xpToNext(l);
  return xp;
}
export function levelFromXp(xp) {
  let level = 1;
  let remaining = Math.max(0, xp);
  while (remaining >= xpToNext(level) && level < 99) {
    remaining -= xpToNext(level);
    level++;
  }
  return { level, xpIntoLevel: remaining, xpForNext: xpToNext(level), progress: remaining / xpToNext(level) };
}
export function levelUpBonus(newLevel) { return 1000 + newLevel * 250; }

// ---------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------
export function upgradeLevel(upgrades, component) {
  return clamp(Math.floor((upgrades && upgrades[component]) || 0), 0, GAME.maxUpgradeLevel);
}
export function getUpgradeCost(vehicleId, componentId, currentLevel) {
  const spec = VEHICLE_BY_ID[vehicleId];
  const comp = UPGRADE_COMPONENTS.find((c) => c.id === componentId);
  if (!spec || !comp || currentLevel >= GAME.maxUpgradeLevel) return null;
  const tier = clamp(0.7 + spec.price / 500000, 0.7, 3.2);
  return roundTo(comp.baseCost * tier * Math.pow(currentLevel + 1, 1.55), 10);
}
export function getUpgradeEffects(upgrades = {}) {
  const engine = upgradeLevel(upgrades, 'engine');
  const turbo = upgradeLevel(upgrades, 'turbo');
  const gearbox = upgradeLevel(upgrades, 'gearbox');
  const tires = upgradeLevel(upgrades, 'tires');
  const brakes = upgradeLevel(upgrades, 'brakes');
  const chassis = upgradeLevel(upgrades, 'chassis');
  return {
    engine, turbo, gearbox, tires, brakes, chassis,
    powerMult: 1 + 0.065 * engine + 0.045 * turbo,
    massMult: 1 - 0.025 * chassis,
    gripMult: 1 + 0.04 * tires,
    wetBonus: 0.03 * tires,
    brakeMult: 1 + 0.06 * brakes,
    aeroMult: 1 + 0.05 * chassis,
    shiftMult: 1 - 0.11 * gearbox,
    launchMult: 1 + 0.02 * gearbox,
    nitroBonus: 0.035 * turbo,
  };
}

// Effective car spec after upgrades. Used for physics, PR and UI stat bars.
export function getEffectiveSpec(vehicleOrId, upgrades = {}) {
  const vehicle = typeof vehicleOrId === 'string' ? VEHICLE_BY_ID[vehicleOrId] : vehicleOrId;
  if (!vehicle) throw new Error('Unknown vehicle');
  const base = vehicle.specs;
  const eff = getUpgradeEffects(upgrades);
  const power = base.power * eff.powerMult;
  const mass = base.mass * eff.massMult;
  const topSpeed = base.topSpeed * (1 + 0.021 * eff.engine + 0.016 * eff.turbo + 0.004 * eff.chassis);
  const accel100 = base.accel100 / (1 + 0.03 * eff.engine + 0.035 * eff.turbo + 0.012 * eff.chassis + 0.01 * eff.gearbox + 0.014 * eff.tires);
  return {
    ...base,
    vehicleId: vehicle.id,
    power, mass, topSpeed, accel100,
    torque: base.torque * (1 + 0.055 * eff.engine + 0.06 * eff.turbo),
    grip: base.grip * eff.gripMult,
    wetBonus: eff.wetBonus,
    brakeG: base.brakeG * eff.brakeMult,
    downforce: base.downforce * eff.aeroMult,
    shiftTime: base.shiftTime * eff.shiftMult,
    launch: base.launch * eff.launchMult,
    nitroPower: base.nitroPower + eff.nitroBonus,
    upgrades: { ...upgrades },
  };
}

export function computePR(vehicleOrId, upgrades = {}) {
  const s = getEffectiveSpec(vehicleOrId, upgrades);
  const driveBonus = s.drive === 'AWD' ? 20 : 0;
  const pr = 240
    + (s.power - 300) * 0.16
    + (s.topSpeed - 270) * 0.65
    + (s.grip - 1.05) * 140
    + (s.brakeG - 1.1) * 60
    + s.downforce * 20
    + (0.22 - s.shiftTime) * 70
    + driveBonus
    + (1.4 - s.mass / 1500) * 30;
  return Math.round(pr);
}

// UI stat bars (0..100) for a vehicle with upgrades.
export function vehicleStatBars(vehicleOrId, upgrades = {}) {
  const s = getEffectiveSpec(vehicleOrId, upgrades);
  const eff = getUpgradeEffects(upgrades);
  const speed = clamp((s.topSpeed - 230) / (430 - 230), 0, 1) * 100;
  const accel = clamp((6.0 - s.accel100) / (6.0 - 1.9), 0, 1) * 100;
  const handling = clamp((s.grip - 1.05) / (1.5 - 1.05), 0, 1) * 70 + clamp((s.downforce - 0.3) / (1.4 - 0.3), 0, 1) * 20 + clamp((s.brakeG - 1.1) / 0.7, 0, 1) * 10;
  const nitro = clamp((s.nitroPower - 1.32) / (1.6 - 1.32), 0, 1) * 80 + clamp(eff.turbo / 5, 0, 1) * 20;
  const braking = clamp((s.brakeG - 1.1) / 0.7, 0, 1) * 70 + clamp((1.6 - s.mass / 1500), 0, 1) * 30;
  return {
    speed: Math.round(clamp(speed, 4, 100)),
    accel: Math.round(clamp(accel, 4, 100)),
    handling: Math.round(clamp(handling, 4, 100)),
    nitro: Math.round(clamp(nitro, 4, 100)),
    braking: Math.round(clamp(braking, 4, 100)),
    pr: computePR(vehicleOrId, upgrades),
  };
}

// ---------------------------------------------------------------------------
// Rewards
// ---------------------------------------------------------------------------
const POSITION_FACTORS = [1, 0.82, 0.7, 0.6, 0.52, 0.45, 0.39, 0.34, 0.3, 0.27, 0.24, 0.22];
const MODE_BASE_CREDITS = { race: 5200, time_trial: 3000, elimination: 6200, knockout: 6200, checkpoint: 5600, free_drive: 0 };
const MODE_BASE_XP = { race: 450, time_trial: 300, elimination: 520, knockout: 520, checkpoint: 480, free_drive: 0 };

export function positionFactor(position) {
  const p = clamp(Math.floor(position || 1), 1, POSITION_FACTORS.length);
  return POSITION_FACTORS[p - 1];
}

/**
 * Compute the full reward breakdown for a completed race.
 * `eventId` switches to career-event reward tables.
 */
export function computeRaceRewards(params) {
  const {
    mode, position = 1, totalRacers = 8, laps = 3, difficulty = 'pro', weather = 'clear',
    eventId = null, firstClear = true, status = 'finished', beatLapPB = false, beatTotalPB = false,
  } = params;
  const breakdown = {
    baseCredits: 0, baseXp: 0, positionMult: 1, difficultyMult: 1, lapsMult: 1, weatherMult: 1,
    performanceMult: 1, firstClearBonus: 0, pbBonus: 0, statusMult: 1, replayMult: 1,
    credits: 0, xp: 0, career: !!eventId,
  };
  if (mode === 'free_drive' && !eventId) return breakdown;

  const statusMult = status === 'finished' ? 1 : status === 'eliminated' ? 0.25 : 0.15;
  const posMult = positionFactor(position);
  breakdown.statusMult = statusMult;

  if (eventId) {
    const event = EVENT_BY_ID[eventId];
    if (!event) return breakdown;
    const cleared = status === 'finished' && firstClear;
    breakdown.baseCredits = event.rewardCredits;
    breakdown.baseXp = event.rewardXp;
    breakdown.positionMult = posMult;
    let credits = event.rewardCredits * posMult;
    let xp = event.rewardXp * posMult;
    if (cleared) {
      breakdown.firstClearBonus = event.firstClearBonus;
      credits += event.firstClearBonus;
      xp += Math.round(event.rewardXp * 0.5);
    } else {
      // Repeat or incomplete attempt: reduced reward, no completion credit.
      breakdown.replayMult = 0.35;
      credits *= 0.35 * statusMult;
      xp *= 0.35 * statusMult;
    }
    breakdown.credits = roundTo(credits, 10);
    breakdown.xp = roundTo(xp, 5);
    return breakdown;
  }

  const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.pro;
  const wx = WEATHER[weather] || WEATHER.clear;
  const base = MODE_BASE_CREDITS[mode] ?? 0;
  const baseXp = MODE_BASE_XP[mode] ?? 0;
  const isLapMode = mode === 'race' || mode === 'time_trial' || mode === 'checkpoint';
  const lapsMult = isLapMode ? clamp((laps || 3) / 3, 0.55, 1.7) : clamp((totalRacers || 8) / 8, 0.6, 1.1);
  breakdown.baseCredits = base;
  breakdown.baseXp = baseXp;
  breakdown.positionMult = posMult;
  breakdown.difficultyMult = diff.rewardMult;
  breakdown.lapsMult = lapsMult;
  breakdown.weatherMult = wx.rewardMult;

  let credits = base * posMult * diff.rewardMult * lapsMult * wx.rewardMult * statusMult;
  let xp = baseXp * posMult * (0.75 + 0.25 * diff.rewardMult + 0.15 * (lapsMult - 1)) * statusMult;

  if (mode === 'time_trial' && status === 'finished') {
    if (beatLapPB) { breakdown.pbBonus += 1500; xp += 150; }
    if (beatTotalPB) { breakdown.pbBonus += 800; xp += 80; }
    credits += breakdown.pbBonus;
  }

  breakdown.credits = roundTo(credits, 10);
  breakdown.xp = roundTo(xp, 5);
  return breakdown;
}

// ---------------------------------------------------------------------------
// Career helpers
// ---------------------------------------------------------------------------
export function getChampionshipEvents(championshipId) {
  return CAREER_EVENTS.filter((e) => e.championshipId === championshipId).sort((a, b) => a.order - b.order);
}

/**
 * Evaluate unlock state of career events given career progress map
 * (eventId -> {completed}) and championship completion map.
 */
export function evaluateCareer(progressByEvent = {}, championshipDone = {}) {
  const result = {};
  for (const champ of CHAMPIONSHIPS) {
    const events = getChampionshipEvents(champ.id);
    const champUnlocked = !champ.required || !!championshipDone[champ.required];
    let prevDone = true;
    const evals = events.map((ev, idx) => {
      const prog = progressByEvent[ev.id] || null;
      const completed = !!(prog && prog.completed);
      const unlocked = champUnlocked && (idx === 0 || prevDone);
      prevDone = prevDone && completed;
      return { ...ev, completed, unlocked, progress: prog };
    });
    const completedCount = evals.filter((e) => e.completed).length;
    const allDone = completedCount === evals.length;
    result[champ.id] = {
      ...champ, unlocked: champUnlocked, events: evals, completedCount, totalCount: evals.length,
      completed: allDone || !!championshipDone[champ.id],
    };
  }
  return result;
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------
export function achievementProgress(def, stats, extra = {}) {
  let value = 0;
  switch (def.stat) {
    case 'wins': value = stats.wins || 0; break;
    case 'podiums': value = stats.podiums || 0; break;
    case 'races_completed': value = stats.races_completed || 0; break;
    case 'top_speed_kmh': value = stats.top_speed_kmh || 0; break;
    case 'total_drift_m': value = stats.total_drift_m || 0; break;
    case 'total_nitro_s': value = stats.total_nitro_s || 0; break;
    case 'cars_owned': value = extra.carsOwned || 0; break;
    case 'upgrades_installed': value = stats.upgrades_installed || 0; break;
    case 'career_wins': value = stats.career_wins || 0; break;
    case 'tracks_raced': value = extra.tracksRaced || 0; break;
    case 'credits_earned': value = stats.credits_earned || 0; break;
    case 'legend_wins': value = stats.legend_wins || 0; break;
    default: value = 0;
  }
  return clamp(value, 0, def.goal);
}

// ---------------------------------------------------------------------------
// Misc helpers
// ---------------------------------------------------------------------------
export function getTrackUnlockInfo(trackId) {
  const t = TRACK_BY_ID[trackId];
  if (!t) return null;
  return t.unlock;
}
export function formatTime(ms) {
  if (ms == null || !isFinite(ms) || ms <= 0) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(milli).padStart(3, '0')}`;
}
export function formatLapTime(ms) {
  if (ms == null || !isFinite(ms) || ms <= 0) return '--.--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = Math.floor(ms % 1000);
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}.${String(milli).padStart(3, '0')}` : `${s}.${String(milli).padStart(3, '0')}`;
}
export function formatNumber(n) {
  return Math.round(n || 0).toLocaleString('en-US');
}
export function formatCredits(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
  if (n >= 10000) return (n / 1000).toFixed(1) + 'K';
  return formatNumber(n);
}

// AI names pool
export const AI_DRIVERS = [
  { name: 'K. Sato', personality: 'aggressive', country: 'JP' },
  { name: 'L. Moretti', personality: 'technical', country: 'IT' },
  { name: 'A. Reyes', personality: 'balanced', country: 'ES' },
  { name: 'M. Kane', personality: 'flashy', country: 'US' },
  { name: 'E. Lindqvist', personality: 'technical', country: 'SE' },
  { name: 'D. Okafor', personality: 'aggressive', country: 'NG' },
  { name: 'J. Laurent', personality: 'balanced', country: 'FR' },
  { name: 'R. Vega', personality: 'flashy', country: 'MX' },
  { name: 'S. Ivanova', personality: 'aggressive', country: 'RU' },
  { name: 'T. Nakamura', personality: 'technical', country: 'JP' },
  { name: 'C. Brennan', personality: 'balanced', country: 'IE' },
  { name: 'N. Al-Farsi', personality: 'flashy', country: 'AE' },
  { name: 'V. Horvath', personality: 'aggressive', country: 'HU' },
  { name: 'B. Mwangi', personality: 'technical', country: 'KE' },
];

export { VEHICLES, VEHICLE_BY_ID, UPGRADE_COMPONENTS, DIFFICULTIES, WEATHER, RACE_MODES, EVENT_BY_ID, CAREER_EVENTS, CHAMPIONSHIPS, ACHIEVEMENTS, TRACK_BY_ID, TRACK_LENGTHS, FINISHES };
