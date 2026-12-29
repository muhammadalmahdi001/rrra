// APEX VELOCITY — Authoritative game store: state, transactions, progression, validation.
import {
  VEHICLE_BY_ID, TRACK_BY_ID, WEATHER, DIFFICULTIES, RACE_MODES, EVENT_BY_ID, ACHIEVEMENTS,
  CHAMPIONSHIPS, UPGRADE_COMPONENTS, FINISHES, GAME, PAINT_COLORS, TRACK_LENGTHS, CAREER_EVENTS,
} from '../shared/catalog.js';
import {
  getEffectiveSpec, computePR, computeRaceRewards, levelFromXp, levelUpBonus, getUpgradeCost,
  evaluateCareer, getChampionshipEvents, clamp, formatTime,
} from '../shared/logic.js';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const FINISH_IDS = new Set(FINISHES.map((f) => f.id));
const nowIso = () => new Date().toISOString();
const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

// ---------------------------------------------------------------------------
// Player bootstrap
// ---------------------------------------------------------------------------
export function ensurePlayer(db, playerId = 1, name = 'Racer One') {
  let player = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
  if (player) return player;
  const tx = db.transaction(() => {
    db.prepare('INSERT INTO players (id, name, level, xp, credits, tokens) VALUES (?, ?, 1, 0, ?, 0)')
      .run(playerId, name, GAME.startingCredits);
    db.prepare('INSERT INTO player_settings (player_id) VALUES (?)').run(playerId);
    db.prepare(`INSERT INTO statistics (player_id) VALUES (?)`).run(playerId);
    const starter = VEHICLE_BY_ID[GAME.starterVehicle];
    db.prepare(`INSERT INTO player_vehicles (player_id, vehicle_id, paint, finish, rim_color, caliper_color, stripes, is_selected)
                VALUES (?, ?, ?, 'metallic', '#c0c7d0', '#ff3b30', 0, 1)`)
      .run(playerId, starter.id, starter.paint);
    db.prepare('INSERT INTO vehicle_upgrades (player_id, vehicle_id) VALUES (?, ?)').run(playerId, starter.id);
    const insTrack = db.prepare('INSERT OR IGNORE INTO unlocked_tracks (player_id, track_id) VALUES (?, ?)');
    for (const t of Object.values(TRACK_BY_ID)) {
      if (t.unlock.type === 'free') insTrack.run(playerId, t.id);
    }
    writeSaveSnapshot(db, playerId);
  });
  tx();
  player = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
  return player;
}

// ---------------------------------------------------------------------------
// Snapshots / save games
// ---------------------------------------------------------------------------
export function writeSaveSnapshot(db, playerId) {
  const snapshot = {
    version: 1,
    savedAt: nowIso(),
    player: db.prepare('SELECT * FROM players WHERE id = ?').get(playerId),
    settings: db.prepare('SELECT * FROM player_settings WHERE player_id = ?').get(playerId),
    vehicles: db.prepare('SELECT * FROM player_vehicles WHERE player_id = ? ORDER BY id').all(playerId),
    upgrades: db.prepare('SELECT * FROM vehicle_upgrades WHERE player_id = ?').all(playerId),
    unlockedTracks: db.prepare('SELECT track_id FROM unlocked_tracks WHERE player_id = ? ORDER BY track_id').all(playerId).map((r) => r.track_id),
    career: db.prepare('SELECT * FROM career_progress WHERE player_id = ?').all(playerId),
    championships: db.prepare('SELECT * FROM championship_progress WHERE player_id = ?').all(playerId),
    achievements: db.prepare('SELECT * FROM achievements WHERE player_id = ?').all(playerId),
    personalBests: db.prepare('SELECT * FROM personal_bests WHERE player_id = ?').all(playerId),
    statistics: db.prepare('SELECT * FROM statistics WHERE player_id = ?').get(playerId),
    races: db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(rewards_credits),0) AS earned FROM race_history WHERE player_id = ?').get(playerId),
  };
  db.prepare(`INSERT INTO game_saves (player_id, save_version, snapshot_json, updated_at) VALUES (?, 1, ?, ?)
              ON CONFLICT(player_id) DO UPDATE SET snapshot_json = excluded.snapshot_json, updated_at = excluded.updated_at, save_version = 1`)
    .run(playerId, JSON.stringify(snapshot), snapshot.savedAt);
}

export function readSave(db, playerId = 1) {
  const row = db.prepare('SELECT * FROM game_saves WHERE player_id = ?').get(playerId);
  if (!row) return null;
  let snapshot = null;
  try { snapshot = JSON.parse(row.snapshot_json); } catch { /* corrupted snapshot */ }
  return snapshot;
}

// ---------------------------------------------------------------------------
// Serialisation
// ---------------------------------------------------------------------------
function mapSettings(row) {
  return {
    quality: row.quality, masterVolume: row.master_volume, musicVolume: row.music_volume,
    sfxVolume: row.sfx_volume, camera: row.camera, showFps: !!row.show_fps,
    adaptiveQuality: !!row.adaptive_quality, assistSteer: !!row.assist_steer,
    assistTraction: !!row.assist_traction, assistAbs: !!row.assist_abs,
  };
}

export function getAchievementsState(db, playerId) {
  const rows = db.prepare('SELECT * FROM achievements WHERE player_id = ?').all(playerId);
  const map = new Map(rows.map((r) => [r.achievement_id, r]));
  const stats = db.prepare('SELECT * FROM statistics WHERE player_id = ?').get(playerId) || {};
  const carsOwned = db.prepare('SELECT COUNT(*) AS c FROM player_vehicles WHERE player_id = ?').get(playerId).c;
  const tracksRaced = db.prepare('SELECT COUNT(DISTINCT track_id) AS c FROM race_history WHERE player_id = ?').get(playerId).c;
  const extra = { carsOwned, tracksRaced };
  return ACHIEVEMENTS.map((def) => {
    const row = map.get(def.id);
    let value = 0;
    switch (def.stat) {
      case 'wins': value = stats.wins || 0; break;
      case 'podiums': value = stats.podiums || 0; break;
      case 'races_completed': value = stats.races_completed || 0; break;
      case 'top_speed_kmh': value = stats.top_speed_kmh || 0; break;
      case 'total_drift_m': value = stats.total_drift_m || 0; break;
      case 'total_nitro_s': value = stats.total_nitro_s || 0; break;
      case 'cars_owned': value = carsOwned; break;
      case 'upgrades_installed': value = stats.upgrades_installed || 0; break;
      case 'career_wins': value = stats.career_wins || 0; break;
      case 'tracks_raced': value = tracksRaced; break;
      case 'credits_earned': value = stats.credits_earned || 0; break;
      case 'legend_wins': value = stats.legend_wins || 0; break;
      default: value = 0;
    }
    const progress = row ? Math.max(row.progress || 0, value) : value;
    return {
      id: def.id, name: def.name, desc: def.desc, icon: def.icon, goal: def.goal,
      rewardCredits: def.rewardCredits, stat: def.stat,
      progress: Math.min(def.goal, progress), unlockedAt: row?.unlocked_at || null,
    };
  });
}

export function getState(db, playerId = 1) {
  ensurePlayer(db, playerId);
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
  const settingsRow = db.prepare('SELECT * FROM player_settings WHERE player_id = ?').get(playerId);
  const vehiclesRows = db.prepare(`
    SELECT pv.*, COALESCE(vu.engine,0) AS engine, COALESCE(vu.turbo,0) AS turbo,
           COALESCE(vu.gearbox,0) AS gearbox, COALESCE(vu.tires,0) AS tires,
           COALESCE(vu.brakes,0) AS brakes, COALESCE(vu.chassis,0) AS chassis
    FROM player_vehicles pv LEFT JOIN vehicle_upgrades vu
      ON vu.player_id = pv.player_id AND vu.vehicle_id = pv.vehicle_id
    WHERE pv.player_id = ? ORDER BY pv.id`).all(playerId);
  const vehicles = vehiclesRows.map((r) => ({
    vehicleId: r.vehicle_id, paint: r.paint, finish: r.finish, rimColor: r.rim_color,
    caliperColor: r.caliper_color, stripes: !!r.stripes, selected: !!r.is_selected,
    acquiredAt: r.acquired_at,
    upgrades: { engine: r.engine, turbo: r.turbo, gearbox: r.gearbox, tires: r.tires, brakes: r.brakes, chassis: r.chassis },
    pr: computePR(r.vehicle_id, { engine: r.engine, turbo: r.turbo, gearbox: r.gearbox, tires: r.tires, brakes: r.brakes, chassis: r.chassis }),
  }));
  // Guard: if no selected vehicle (should not happen), select first
  let selected = vehicles.find((v) => v.selected);
  if (!selected && vehicles.length) {
    db.prepare('UPDATE player_vehicles SET is_selected = 1 WHERE player_id = ? AND vehicle_id = ?').run(playerId, vehicles[0].vehicleId);
    vehicles[0].selected = true; selected = vehicles[0];
  }
  const careerRows = db.prepare('SELECT * FROM career_progress WHERE player_id = ?').all(playerId);
  const career = {};
  for (const r of careerRows) {
    career[r.event_id] = {
      completed: !!r.completed, bestPosition: r.best_position, bestTimeMs: r.best_time_ms,
      stars: r.stars, attempts: r.attempts, completedAt: r.completed_at, championshipId: r.championship_id,
    };
  }
  const champRows = db.prepare('SELECT * FROM championship_progress WHERE player_id = ?').all(playerId);
  const championships = {};
  for (const r of champRows) championships[r.championship_id] = { completed: !!r.completed, completedAt: r.completed_at };
  const unlockedTracks = db.prepare('SELECT track_id FROM unlocked_tracks WHERE player_id = ? ORDER BY unlocked_at, track_id').all(playerId).map((r) => r.track_id);
  const statsRow = db.prepare('SELECT * FROM statistics WHERE player_id = ?').get(playerId) || {};
  const stats = {
    racesCompleted: statsRow.races_completed || 0, wins: statsRow.wins || 0, podiums: statsRow.podiums || 0,
    losses: statsRow.losses || 0, totalDistanceKm: round3(statsRow.total_distance_km), totalDriftM: Math.round(statsRow.total_drift_m || 0),
    totalNitroS: Math.round(statsRow.total_nitro_s || 0), topSpeedKmh: Math.round(statsRow.top_speed_kmh || 0),
    creditsEarned: statsRow.credits_earned || 0, legendWins: statsRow.legend_wins || 0, careerWins: statsRow.career_wins || 0,
    upgradesInstalled: statsRow.upgrades_installed || 0, playTimeS: Math.round(statsRow.play_time_s || 0),
  };
  const pbs = db.prepare('SELECT * FROM personal_bests WHERE player_id = ?').all(playerId).map((r) => ({
    trackId: r.track_id, modeGroup: r.mode_group, bestLapMs: r.best_lap_ms, bestTotalMs: r.best_total_ms,
    vehicleId: r.vehicle_id, updatedAt: r.updated_at,
  }));
  const history = db.prepare(`SELECT id, track_id, mode, difficulty, weather, laps, vehicle_id, event_id, position,
      total_racers, total_time_ms, best_lap_ms, top_speed_kmh, drift_m, status, rewards_credits, rewards_xp, created_at
      FROM race_history WHERE player_id = ? ORDER BY id DESC LIMIT 12`).all(playerId).map((r) => ({
    id: r.id, trackId: r.track_id, mode: r.mode, difficulty: r.difficulty, weather: r.weather, laps: r.laps,
    vehicleId: r.vehicle_id, eventId: r.event_id, position: r.position, totalRacers: r.total_racers,
    totalTimeMs: r.total_time_ms, bestLapMs: r.best_lap_ms, topSpeedKph: r.top_speed_kmh, driftM: r.drift_m,
    status: r.status, credits: r.rewards_credits, xp: r.rewards_xp, createdAt: r.created_at,
  }));
  const saveRow = db.prepare('SELECT updated_at, save_version, length(snapshot_json) AS size FROM game_saves WHERE player_id = ?').get(playerId);
  const lvl = levelFromXp(p.xp);
  return {
    player: {
      id: p.id, name: p.name, level: p.level, xp: p.xp, credits: p.credits, tokens: p.tokens,
      xpIntoLevel: lvl.xpIntoLevel, xpForNext: lvl.xpForNext, progress: lvl.progress,
      createdAt: p.created_at, updatedAt: p.updated_at,
    },
    settings: mapSettings(settingsRow),
    vehicles, selectedVehicleId: selected ? selected.vehicleId : null,
    career, championships, unlockedTracks,
    achievements: getAchievementsState(db, playerId),
    stats, personalBests: pbs, history,
    save: saveRow ? { updatedAt: saveRow.updated_at, version: saveRow.save_version, bytes: saveRow.size } : null,
    schemaVersion: db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v,
  };
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------
export function evaluateAchievements(db, playerId) {
  const list = getAchievementsState(db, playerId);
  const ins = db.prepare(`INSERT INTO achievements (player_id, achievement_id, progress, unlocked_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(player_id, achievement_id) DO UPDATE SET progress = excluded.progress,
      unlocked_at = COALESCE(achievements.unlocked_at, excluded.unlocked_at)`);
  const newly = [];
  let total = 0;
  for (const a of list) {
    if (!a.unlockedAt && a.progress >= a.goal) {
      const ts = nowIso();
      ins.run(playerId, a.id, a.goal, ts);
      newly.push({ id: a.id, name: a.name, desc: a.desc, rewardCredits: a.rewardCredits });
      total += a.rewardCredits;
    } else {
      // keep progress fresh (unlocked_at null when not yet unlocked)
      const existing = db.prepare('SELECT progress FROM achievements WHERE player_id = ? AND achievement_id = ?').get(playerId, a.id);
      if (!existing || existing.progress < a.progress) {
        if (existing) db.prepare('UPDATE achievements SET progress = ? WHERE player_id = ? AND achievement_id = ?').run(a.progress, playerId, a.id);
        else ins.run(playerId, a.id, a.progress, null);
      }
    }
  }
  if (total > 0) {
    db.prepare("UPDATE players SET credits = credits + ?, updated_at = ? WHERE id = ?").run(total, nowIso(), playerId);
  }
  return { newlyUnlocked: newly, creditsAwarded: total };
}

// ---------------------------------------------------------------------------
// Garage operations
// ---------------------------------------------------------------------------
export function buyVehicle(db, playerId, vehicleId) {
  ensurePlayer(db, playerId);
  const v = VEHICLE_BY_ID[vehicleId];
  if (!v) throw new ApiError(404, 'Unknown vehicle');
  const tx = db.transaction(() => {
    const owned = db.prepare('SELECT 1 FROM player_vehicles WHERE player_id = ? AND vehicle_id = ?').get(playerId, vehicleId);
    if (owned) throw new ApiError(409, 'Vehicle already owned');
    const p = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
    if (p.level < v.unlockLevel) throw new ApiError(400, `Requires level ${v.unlockLevel}`);
    if (p.credits < v.price) throw new ApiError(400, 'Not enough credits');
    db.prepare('UPDATE players SET credits = credits - ?, updated_at = ? WHERE id = ?').run(v.price, nowIso(), playerId);
    db.prepare(`INSERT INTO player_vehicles (player_id, vehicle_id, paint, finish, rim_color, caliper_color, stripes, is_selected)
                VALUES (?, ?, ?, 'metallic', '#c0c7d0', '#ff3b30', 0, 0)`).run(playerId, v.id, v.paint);
    db.prepare('INSERT INTO vehicle_upgrades (player_id, vehicle_id) VALUES (?, ?)').run(playerId, v.id);
    const ach = evaluateAchievements(db, playerId);
    writeSaveSnapshot(db, playerId);
    return ach;
  });
  const ach = tx();
  return { purchased: v.id, ...ach, state: getState(db, playerId) };
}

export function upgradeVehicle(db, playerId, vehicleId, component) {
  ensurePlayer(db, playerId);
  const comp = UPGRADE_COMPONENTS.find((c) => c.id === component);
  if (!comp) throw new ApiError(400, 'Unknown upgrade component');
  if (!VEHICLE_BY_ID[vehicleId]) throw new ApiError(404, 'Unknown vehicle');
  const tx = db.transaction(() => {
    const owned = db.prepare('SELECT 1 FROM player_vehicles WHERE player_id = ? AND vehicle_id = ?').get(playerId, vehicleId);
    if (!owned) throw new ApiError(403, 'You do not own this vehicle');
    const row = db.prepare('SELECT * FROM vehicle_upgrades WHERE player_id = ? AND vehicle_id = ?').get(playerId, vehicleId);
    const current = row ? row[component] : 0;
    if (current >= GAME.maxUpgradeLevel) throw new ApiError(400, 'Already at maximum level');
    const cost = getUpgradeCost(vehicleId, component, current);
    const p = db.prepare('SELECT credits FROM players WHERE id = ?').get(playerId);
    if (p.credits < cost) throw new ApiError(400, 'Not enough credits');
    db.prepare(`UPDATE players SET credits = credits - ?, updated_at = ? WHERE id = ?`).run(cost, nowIso(), playerId);
    if (!row) {
      db.prepare(`INSERT INTO vehicle_upgrades (player_id, vehicle_id, ${component}) VALUES (?, ?, 1)`).run(playerId, vehicleId);
    } else {
      // component is whitelisted by UPGRADE_COMPONENTS
      db.prepare(`UPDATE vehicle_upgrades SET ${component} = ${component} + 1, updated_at = ? WHERE player_id = ? AND vehicle_id = ?`).run(nowIso(), playerId, vehicleId);
    }
    db.prepare('UPDATE statistics SET upgrades_installed = upgrades_installed + 1, updated_at = ? WHERE player_id = ?').run(nowIso(), playerId);
    const ach = evaluateAchievements(db, playerId);
    writeSaveSnapshot(db, playerId);
    return { level: current + 1, cost, ...ach };
  });
  const result = tx();
  return { vehicleId, component, ...result, state: getState(db, playerId) };
}

export function customizeVehicle(db, playerId, vehicleId, customization = {}) {
  ensurePlayer(db, playerId);
  if (!VEHICLE_BY_ID[vehicleId]) throw new ApiError(404, 'Unknown vehicle');
  const tx = db.transaction(() => {
    const row = db.prepare('SELECT * FROM player_vehicles WHERE player_id = ? AND vehicle_id = ?').get(playerId, vehicleId);
    if (!row) throw new ApiError(403, 'You do not own this vehicle');
    const paint = customization.paint && HEX.test(customization.paint) ? customization.paint.toLowerCase() : row.paint;
    const finish = customization.finish && FINISH_IDS.has(customization.finish) ? customization.finish : row.finish;
    const rim = customization.rimColor && HEX.test(customization.rimColor) ? customization.rimColor.toLowerCase() : row.rim_color;
    const caliper = customization.caliperColor && HEX.test(customization.caliperColor) ? customization.caliperColor.toLowerCase() : row.caliper_color;
    const stripes = customization.stripes != null ? (customization.stripes ? 1 : 0) : row.stripes;
    db.prepare(`UPDATE player_vehicles SET paint = ?, finish = ?, rim_color = ?, caliper_color = ?, stripes = ? WHERE player_id = ? AND vehicle_id = ?`)
      .run(paint, finish, rim, caliper, stripes, playerId, vehicleId);
    writeSaveSnapshot(db, playerId);
  });
  tx();
  return { vehicleId, state: getState(db, playerId) };
}

export function selectVehicle(db, playerId, vehicleId) {
  ensurePlayer(db, playerId);
  if (!VEHICLE_BY_ID[vehicleId]) throw new ApiError(404, 'Unknown vehicle');
  const tx = db.transaction(() => {
    const owned = db.prepare('SELECT 1 FROM player_vehicles WHERE player_id = ? AND vehicle_id = ?').get(playerId, vehicleId);
    if (!owned) throw new ApiError(403, 'You do not own this vehicle');
    db.prepare('UPDATE player_vehicles SET is_selected = 0 WHERE player_id = ?').run(playerId);
    db.prepare('UPDATE player_vehicles SET is_selected = 1 WHERE player_id = ? AND vehicle_id = ?').run(playerId, vehicleId);
    writeSaveSnapshot(db, playerId);
  });
  tx();
  return { selectedVehicleId: vehicleId, state: getState(db, playerId) };
}

export function unlockTrack(db, playerId, trackId) {
  ensurePlayer(db, playerId);
  const track = TRACK_BY_ID[trackId];
  if (!track) throw new ApiError(404, 'Unknown track');
  const tx = db.transaction(() => {
    const already = db.prepare('SELECT 1 FROM unlocked_tracks WHERE player_id = ? AND track_id = ?').get(playerId, trackId);
    if (already) throw new ApiError(409, 'Track already unlocked');
    if (track.unlock.type === 'free') {
      db.prepare('INSERT OR IGNORE INTO unlocked_tracks (player_id, track_id) VALUES (?, ?)').run(playerId, trackId);
      writeSaveSnapshot(db, playerId);
      return { cost: 0 };
    }
    const price = track.unlock.price || 0;
    const p = db.prepare('SELECT credits FROM players WHERE id = ?').get(playerId);
    if (p.credits < price) throw new ApiError(400, 'Not enough credits');
    db.prepare('UPDATE players SET credits = credits - ?, updated_at = ? WHERE id = ?').run(price, nowIso(), playerId);
    db.prepare('INSERT INTO unlocked_tracks (player_id, track_id) VALUES (?, ?)').run(playerId, trackId);
    writeSaveSnapshot(db, playerId);
    return { cost: price };
  });
  const r = tx();
  return { trackId, ...r, state: getState(db, playerId) };
}

export function updateSettings(db, playerId, patch = {}) {
  ensurePlayer(db, playerId);
  const cur = db.prepare('SELECT * FROM player_settings WHERE player_id = ?').get(playerId);
  const num = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(Math.round(n * 100) / 100, 0, 1) : fallback;
  };
  const quality = ['low', 'medium', 'high', 'ultra'].includes(patch.quality) ? patch.quality : cur.quality;
  const camera = ['chase', 'close', 'hood'].includes(patch.camera) ? patch.camera : cur.camera;
  const bool = (v, fallback) => v === undefined || v === null ? fallback : (v ? 1 : 0);
  db.prepare(`UPDATE player_settings SET quality = ?, master_volume = ?, music_volume = ?, sfx_volume = ?,
      camera = ?, show_fps = ?, adaptive_quality = ?, assist_steer = ?, assist_traction = ?, assist_abs = ?, updated_at = ?
      WHERE player_id = ?`).run(
    quality, num(patch.masterVolume, cur.master_volume), num(patch.musicVolume, cur.music_volume),
    num(patch.sfxVolume, cur.sfx_volume), camera, bool(patch.showFps, cur.show_fps),
    bool(patch.adaptiveQuality, cur.adaptive_quality), bool(patch.assistSteer, cur.assist_steer),
    bool(patch.assistTraction, cur.assist_traction), bool(patch.assistAbs, cur.assist_abs), nowIso(), playerId,
  );
  writeSaveSnapshot(db, playerId);
  return { state: getState(db, playerId) };
}

export function renamePlayer(db, playerId, name) {
  ensurePlayer(db, playerId);
  const clean = String(name || '').trim().replace(/[<>]/g, '').slice(0, 20);
  if (clean.length < 2) throw new ApiError(400, 'Name must be at least 2 characters');
  db.prepare('UPDATE players SET name = ?, updated_at = ? WHERE id = ?').run(clean, nowIso(), playerId);
  writeSaveSnapshot(db, playerId);
  return { state: getState(db, playerId) };
}

// ---------------------------------------------------------------------------
// Race finish (authoritative; idempotent via clientRaceId)
// ---------------------------------------------------------------------------
function sanitizeInt(v, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(n);
}
function starsForPosition(position) {
  return position === 1 ? 3 : position === 2 ? 2 : 1;
}

export function finishRace(db, playerId, payload = {}, repeatPenalty = true) {
  ensurePlayer(db, playerId);
  if (!payload || typeof payload !== 'object') throw new ApiError(400, 'Invalid payload');
  const clientRaceId = String(payload.clientRaceId || '').trim();
  if (!/^[A-Za-z0-9_\-:.]{8,80}$/.test(clientRaceId)) throw new ApiError(400, 'Invalid clientRaceId');
  const existing = db.prepare('SELECT * FROM race_history WHERE client_race_id = ?').get(clientRaceId);
  if (existing) {
    if (existing.player_id !== playerId) throw new ApiError(409, 'Race id already used');
    let rewards = null;
    try { rewards = existing.rewards_json ? JSON.parse(existing.rewards_json) : null; } catch { /* ignore */ }
    if (!rewards) rewards = { raceCredits: existing.rewards_credits, xp: existing.rewards_xp };
    return { duplicate: true, raceId: existing.id, rewards, state: getState(db, playerId) };
  }

  const track = TRACK_BY_ID[payload.trackId];
  if (!track) throw new ApiError(400, 'Unknown track');
  const mode = String(payload.mode || '');
  if (!RACE_MODES[mode] || mode === 'free_drive') throw new ApiError(400, 'Invalid race mode');
  const difficulty = String(payload.difficulty || '');
  if (!DIFFICULTIES[difficulty]) throw new ApiError(400, 'Invalid difficulty');
  const weatherId = String(payload.weather || '');
  if (!track.weather.includes(weatherId) || !WEATHER[weatherId]) throw new ApiError(400, 'Weather is not available on this track');
  const status = ['finished', 'eliminated', 'timeout', 'dnf'].includes(payload.status) ? payload.status : null;
  if (!status) throw new ApiError(400, 'Invalid race status');

  const unlocked = db.prepare('SELECT 1 FROM unlocked_tracks WHERE player_id = ? AND track_id = ?').get(playerId, track.id);
  if (!unlocked) throw new ApiError(403, 'Track is locked');

  const vehicleId = String(payload.vehicleId || '');
  const vehicle = VEHICLE_BY_ID[vehicleId];
  if (!vehicle) throw new ApiError(400, 'Unknown vehicle');
  const ownedRow = db.prepare('SELECT * FROM player_vehicles WHERE player_id = ? AND vehicle_id = ?').get(playerId, vehicleId);
  if (!ownedRow) throw new ApiError(403, 'You do not own this vehicle');
  const upRow = db.prepare('SELECT * FROM vehicle_upgrades WHERE player_id = ? AND vehicle_id = ?').get(playerId, vehicleId) || {};
  const upgrades = { engine: upRow.engine || 0, turbo: upRow.turbo || 0, gearbox: upRow.gearbox || 0, tires: upRow.tires || 0, brakes: upRow.brakes || 0, chassis: upRow.chassis || 0 };
  const spec = getEffectiveSpec(vehicleId, upgrades);
  const pr = computePR(vehicleId, upgrades);

  const eventId = payload.eventId ? String(payload.eventId) : null;
  let event = null;
  let totalRacers = clamp(sanitizeInt(payload.totalRacers, 1), 1, 12);
  let laps = clamp(sanitizeInt(payload.laps, 0), 0, 12);
  let opponents = totalRacers - 1;

  if (eventId) {
    event = EVENT_BY_ID[eventId];
    if (!event) throw new ApiError(404, 'Unknown career event');
    if (payload.trackId !== event.trackId) throw new ApiError(400, 'Career event track mismatch');
    if (mode !== event.mode) throw new ApiError(400, 'Career event mode mismatch');
    if (difficulty !== event.difficulty) throw new ApiError(400, 'Career event difficulty mismatch');
    if (weatherId !== event.weather) throw new ApiError(400, 'Career event weather mismatch');
    if (laps !== event.laps) throw new ApiError(400, 'Career event lap count mismatch');
    if (totalRacers !== event.opponents + 1) throw new ApiError(400, 'Career event field size mismatch');
    if (pr < event.minPR) throw new ApiError(400, `Requires performance rating ${event.minPR}`);
    // availability check
    const cpRows = db.prepare('SELECT * FROM career_progress WHERE player_id = ?').all(playerId);
    const progressMap = {};
    for (const r of cpRows) progressMap[r.event_id] = { completed: !!r.completed };
    const chRows = db.prepare('SELECT * FROM championship_progress WHERE player_id = ?').all(playerId);
    const champDone = {};
    for (const r of chRows) champDone[r.championship_id] = !!r.completed;
    const evalCareer = evaluateCareer(progressMap, champDone);
    const ev = evalCareer[event.championshipId]?.events.find((e) => e.id === event.id);
    if (!ev || !ev.unlocked) throw new ApiError(403, 'Career event is locked');
  } else {
    const def = RACE_MODES[mode];
    if (mode === 'time_trial') {
      if (totalRacers !== 1) throw new ApiError(400, 'Time trial must have exactly one racer');
      laps = clamp(laps, def.minLaps, def.maxLaps);
    } else if (mode === 'knockout') {
      if (totalRacers < 2 || totalRacers > 12) throw new ApiError(400, 'Invalid field size');
      if (laps !== totalRacers) laps = totalRacers;
    } else {
      if (totalRacers < 2 || totalRacers > 12) throw new ApiError(400, 'Invalid field size');
      if (laps < def.minLaps || laps > def.maxLaps) throw new ApiError(400, `Lap count must be ${def.minLaps}-${def.maxLaps}`);
    }
  }

  const position = clamp(sanitizeInt(payload.position, totalRacers), 1, totalRacers);
  if (mode === 'time_trial' && status === 'finished' && position !== 1) throw new ApiError(400, 'Invalid time trial position');
  let totalTimeMs = sanitizeInt(payload.totalTimeMs, 0);
  if (totalTimeMs < 1000 || totalTimeMs > 3600000) throw new ApiError(400, 'Invalid race time');
  let lapTimes = Array.isArray(payload.lapTimes) ? payload.lapTimes.slice(0, 12).map((t) => sanitizeInt(t, 0)) : [];
  if (lapTimes.some((t) => t <= 0)) throw new ApiError(400, 'Invalid lap time');

  // Lap-count requirements
  if (!event && (mode === 'race' || mode === 'checkpoint' || mode === 'time_trial') && status === 'finished') {
    if (lapTimes.length !== laps) throw new ApiError(400, 'Lap times do not match completed laps');
  }
  if (event && ['race', 'checkpoint', 'time_trial'].includes(mode) && status === 'finished') {
    if (lapTimes.length !== laps) throw new ApiError(400, 'Lap times do not match completed laps');
  }
  if (lapTimes.length > Math.max(laps + 1, 1)) throw new ApiError(400, 'Too many lap times');

  // Plausibility checks against the car's real top speed
  const trackLen = TRACK_LENGTHS[track.id] || 1500;
  const topMs = spec.topSpeed / 3.6;
  const minLapMs = (trackLen / (topMs * 1.8)) * 1000;
  for (const lt of lapTimes) {
    if (lt < minLapMs) throw new ApiError(400, 'Implausible lap time');
  }
  if (lapTimes.length) {
    const sum = lapTimes.reduce((a, b) => a + b, 0);
    if (totalTimeMs < sum * 0.88) throw new ApiError(400, 'Total time is inconsistent with lap times');
  }
  if (status === 'finished' && totalTimeMs < minLapMs * Math.min(Math.max(lapTimes.length, 1), 1)) {
    throw new ApiError(400, 'Implausible total race time');
  }
  const bestLapMs = lapTimes.length ? Math.min(...lapTimes) : null;
  const topSpeedKph = clamp(Number(payload.topSpeedKph) || 0, 0, Math.round(spec.topSpeed * 1.4));
  const driftMeters = clamp(Number(payload.driftMeters) || 0, 0, (totalTimeMs / 1000) * 70);
  const nitroUsedSeconds = clamp(Number(payload.nitroUsedSeconds) || 0, 0, totalTimeMs / 1000 + 1);

  // Sanitise classification rows
  let racers = Array.isArray(payload.racers) ? payload.racers.slice(0, 16).map((r, i) => ({
    name: String(r.name || 'Racer').slice(0, 32), isPlayer: !!r.isPlayer,
    vehicleId: VEHICLE_BY_ID[r.vehicleId] ? r.vehicleId : null,
    position: clamp(sanitizeInt(r.position, i + 1), 1, 16),
    totalTimeMs: r.totalTimeMs != null && Number.isFinite(Number(r.totalTimeMs)) ? clamp(sanitizeInt(r.totalTimeMs, 0), 1, 7200000) : null,
    bestLapMs: r.bestLapMs != null && Number.isFinite(Number(r.bestLapMs)) ? clamp(sanitizeInt(r.bestLapMs, 0), 1, 3600000) : null,
    status: ['finished', 'eliminated', 'running', 'dnf'].includes(r.status) ? r.status : 'finished',
  })) : [];
  if (racers.length === 0) {
    for (let i = 1; i <= totalRacers; i++) {
      racers.push({
        name: i === position ? 'You' : `Rival ${i}`, isPlayer: i === position, vehicleId: i === position ? vehicleId : null,
        position: i, totalTimeMs: i === position ? totalTimeMs : null, bestLapMs: i === position ? bestLapMs : null, status: i === position ? status : 'finished',
      });
    }
  }
  if (racers.length > totalRacers) racers = racers.slice(0, totalRacers);
  // Always include a player row
  if (!racers.some((r) => r.isPlayer)) {
    racers.push({ name: 'You', isPlayer: true, vehicleId, position, totalTimeMs, bestLapMs, status });
  }
  racers.forEach((r, i) => { if (r.position < 1) r.position = i + 1; });

  // Career first-clear state before mutation
  let eventWasCompleted = false;
  if (event) {
    const cp = db.prepare('SELECT completed FROM career_progress WHERE player_id = ? AND event_id = ?').get(playerId, event.id);
    eventWasCompleted = !!(cp && cp.completed);
  }
  const firstClear = !!event && status === 'finished' && !eventWasCompleted;

  // Personal best flags before mutation
  const modeGroup = mode === 'time_trial' ? 'time_trial' : 'race';
  const prevPB = db.prepare('SELECT * FROM personal_bests WHERE player_id = ? AND track_id = ? AND mode_group = ?').get(playerId, track.id, modeGroup);
  const beatLapPB = status === 'finished' && bestLapMs != null && (!prevPB || !prevPB.best_lap_ms || bestLapMs < prevPB.best_lap_ms);
  const beatTotalPB = status === 'finished' && (!prevPB || !prevPB.best_total_ms || totalTimeMs < prevPB.best_total_ms);

  const breakdown = computeRaceRewards({
    mode, position, totalRacers, laps, difficulty, weather: weatherId, eventId: event ? event.id : null,
    firstClear, status, beatLapPB, beatTotalPB,
  });

  const finishTx = db.transaction(() => {
    const now = nowIso();
    // Insert race record first (unique constraint on client_race_id protects idempotency)
    const raceInfo = db.prepare(`INSERT INTO race_history
      (player_id, client_race_id, track_id, mode, difficulty, weather, laps, vehicle_id, event_id, position, total_racers,
       total_time_ms, best_lap_ms, top_speed_kmh, drift_m, nitro_s, status, rewards_credits, rewards_xp, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`)
      .run(playerId, clientRaceId, track.id, mode, difficulty, weatherId, laps, vehicleId, event ? event.id : null,
        position, totalRacers, totalTimeMs, bestLapMs, topSpeedKph, round3(driftMeters), round3(nitroUsedSeconds), status, now);
    const raceId = raceInfo.lastInsertRowid;
    const insResult = db.prepare(`INSERT INTO race_results (race_id, racer_name, is_player, vehicle_id, position, total_time_ms, best_lap_ms, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const r of racers) insResult.run(raceId, r.name, r.isPlayer ? 1 : 0, r.vehicleId, r.position, r.totalTimeMs, r.bestLapMs, r.status);

    // Player level / XP
    const p = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
    const levelBefore = p.level;
    const newXp = p.xp + breakdown.xp;
    const newLevel = levelFromXp(newXp).level;
    let levelUpBonusTotal = 0;
    const levelUps = [];
    for (let l = levelBefore + 1; l <= newLevel; l++) {
      const b = levelUpBonus(l);
      levelUpBonusTotal += b;
      levelUps.push({ level: l, bonus: b });
    }

    // Statistics
    const finished = status === 'finished';
    const completedLaps = lapTimes.length;
    const distanceKm = (trackLen * (finished ? Math.max(completedLaps, 0) : completedLaps + 0.35)) / 1000;
    const st = db.prepare('SELECT * FROM statistics WHERE player_id = ?').get(playerId);
    const isWin = finished && position === 1;
    db.prepare(`UPDATE statistics SET
        races_completed = races_completed + ?,
        wins = wins + ?,
        podiums = podiums + ?,
        losses = losses + ?,
        total_distance_km = total_distance_km + ?,
        total_drift_m = total_drift_m + ?,
        total_nitro_s = total_nitro_s + ?,
        top_speed_kmh = MAX(top_speed_kmh, ?),
        credits_earned = credits_earned + ?,
        legend_wins = legend_wins + ?,
        career_wins = career_wins + ?,
        play_time_s = play_time_s + ?,
        updated_at = ?
      WHERE player_id = ?`).run(
      finished ? 1 : 0, isWin ? 1 : 0, finished && position <= 3 ? 1 : 0, finished && position > 1 ? 1 : 0,
      round3(distanceKm), round3(driftMeters), round3(nitroUsedSeconds), round3(topSpeedKph), breakdown.credits,
      isWin && difficulty === 'legend' ? 1 : 0, isWin && event ? 1 : 0, round3(totalTimeMs / 1000), now, playerId,
    );

    // Player currency & XP
    const totalBeforeBonuses = breakdown.credits + levelUpBonusTotal;
    db.prepare('UPDATE players SET credits = credits + ?, xp = ?, level = ?, updated_at = ? WHERE id = ?')
      .run(totalBeforeBonuses, newXp, newLevel, now, playerId);

    // Career progression
    let championshipBonus = 0;
    let championshipCompleted = null;
    let unlockedTrackId = null;
    let stars = 0;
    if (event) {
      const existingCp = db.prepare('SELECT * FROM career_progress WHERE player_id = ? AND event_id = ?').get(playerId, event.id);
      stars = finished ? starsForPosition(position) : 0;
      const bestPos = existingCp && existingCp.best_position != null ? Math.min(existingCp.best_position, position) : position;
      const bestTime = existingCp && existingCp.best_time_ms != null ? Math.min(existingCp.best_time_ms, totalTimeMs) : totalTimeMs;
      const bestStars = existingCp ? Math.max(existingCp.stars, stars) : stars;
      const completedNow = (existingCp && existingCp.completed) ? 1 : (finished ? 1 : 0);
      const completedAt = existingCp && existingCp.completed_at ? existingCp.completed_at : (finished ? now : null);
      if (existingCp) {
        db.prepare(`UPDATE career_progress SET completed = ?, best_position = ?, best_time_ms = ?, stars = ?, attempts = attempts + 1, completed_at = ? WHERE player_id = ? AND event_id = ?`)
          .run(completedNow, bestPos, bestTime, bestStars, completedAt, playerId, event.id);
      } else {
        db.prepare(`INSERT INTO career_progress (player_id, event_id, championship_id, completed, best_position, best_time_ms, stars, attempts, completed_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`).run(playerId, event.id, event.championshipId, completedNow, bestPos, bestTime, bestStars, completedAt);
      }
      // Championship completion check
      const champ = CHAMPIONSHIPS.find((c) => c.id === event.championshipId);
      if (champ) {
        const evs = getChampionshipEvents(champ.id);
        const doneRows = db.prepare(`SELECT event_id FROM career_progress WHERE player_id = ? AND championship_id = ? AND completed = 1`).all(playerId, champ.id);
        const doneSet = new Set(doneRows.map((r) => r.event_id));
        const allDone = evs.every((e) => doneSet.has(e.id));
        const existingChamp = db.prepare('SELECT * FROM championship_progress WHERE player_id = ? AND championship_id = ?').get(playerId, champ.id);
        if (allDone && (!existingChamp || !existingChamp.completed)) {
          if (existingChamp) {
            db.prepare('UPDATE championship_progress SET completed = 1, completed_at = ? WHERE player_id = ? AND championship_id = ?').run(now, playerId, champ.id);
          } else {
            db.prepare('INSERT INTO championship_progress (player_id, championship_id, completed, completed_at) VALUES (?, ?, 1, ?)').run(playerId, champ.id, now);
          }
          championshipCompleted = { id: champ.id, name: champ.name, rewardCredits: champ.rewardCredits, unlockTrack: champ.unlockTrack || null };
          championshipBonus = champ.rewardCredits;
          if (championshipBonus > 0) {
            db.prepare('UPDATE players SET credits = credits + ?, updated_at = ? WHERE id = ?').run(championshipBonus, now, playerId);
          }
          if (champ.unlockTrack) {
            const ins = db.prepare('INSERT OR IGNORE INTO unlocked_tracks (player_id, track_id, unlocked_at) VALUES (?, ?, ?)').run(playerId, champ.unlockTrack, now);
            if (ins.changes > 0) unlockedTrackId = champ.unlockTrack;
          }
        }
      }
    }

    // Personal bests
    if (status === 'finished' && (bestLapMs != null || totalTimeMs)) {
      if (prevPB) {
        db.prepare(`UPDATE personal_bests SET best_lap_ms = ?, best_total_ms = ?, vehicle_id = ?, updated_at = ? WHERE player_id = ? AND track_id = ? AND mode_group = ?`)
          .run(
            bestLapMs != null ? (prevPB.best_lap_ms == null ? bestLapMs : Math.min(prevPB.best_lap_ms, bestLapMs)) : prevPB.best_lap_ms,
            prevPB.best_total_ms == null ? totalTimeMs : Math.min(prevPB.best_total_ms, totalTimeMs),
            vehicleId, now, playerId, track.id, modeGroup,
          );
      } else {
        db.prepare(`INSERT INTO personal_bests (player_id, track_id, mode_group, best_lap_ms, best_total_ms, vehicle_id, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`).run(playerId, track.id, modeGroup, bestLapMs, totalTimeMs, vehicleId, now);
      }
    }

    // Achievements (may award extra credits)
    const ach = evaluateAchievements(db, playerId);

    // Summary
    const summary = {
      breakdown,
      raceCredits: breakdown.credits,
      xp: breakdown.xp,
      levelUpBonus: levelUpBonusTotal,
      levelUps,
      levelBefore, levelAfter: newLevel,
      achievementCredits: ach.creditsAwarded,
      achievements: ach.newlyUnlocked,
      championshipBonus,
      championshipCompleted,
      unlockedTrack: unlockedTrackId,
      firstClear, beatLapPB, beatTotalPB,
      totalCredits: breakdown.credits + levelUpBonusTotal + ach.creditsAwarded + championshipBonus,
    };
    db.prepare('UPDATE race_history SET rewards_credits = ?, rewards_xp = ?, rewards_json = ? WHERE id = ?')
      .run(breakdown.credits + levelUpBonusTotal + ach.creditsAwarded + championshipBonus, breakdown.xp, JSON.stringify(summary), raceId);
    writeSaveSnapshot(db, playerId);
    return { raceId, summary };
  });

  let txResult;
  try {
    txResult = finishTx();
  } catch (err) {
    if (String(err.message || '').includes('UNIQUE constraint failed: race_history.client_race_id')) {
      const dup = finishRace(db, playerId, payload, repeatPenalty); // will hit duplicate path
      return dup;
    }
    throw err;
  }
  return {
    duplicate: false, raceId: txResult.raceId, rewards: txResult.summary,
    state: getState(db, playerId),
  };
}

export { formatTime };
