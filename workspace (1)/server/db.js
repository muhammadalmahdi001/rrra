// APEX VELOCITY — SQLite database layer with versioned migrations.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'apex_velocity.db');

const MIGRATIONS = [
  {
    version: 1,
    name: 'initial_schema',
    up: `
      CREATE TABLE players (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 24),
        level INTEGER NOT NULL DEFAULT 1 CHECK(level >= 1),
        xp INTEGER NOT NULL DEFAULT 0 CHECK(xp >= 0),
        credits INTEGER NOT NULL DEFAULT 25000 CHECK(credits >= 0),
        tokens INTEGER NOT NULL DEFAULT 0 CHECK(tokens >= 0),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE player_settings (
        player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        quality TEXT NOT NULL DEFAULT 'high' CHECK(quality IN ('low','medium','high','ultra')),
        master_volume REAL NOT NULL DEFAULT 0.8 CHECK(master_volume BETWEEN 0 AND 1),
        music_volume REAL NOT NULL DEFAULT 0.45 CHECK(music_volume BETWEEN 0 AND 1),
        sfx_volume REAL NOT NULL DEFAULT 0.85 CHECK(sfx_volume BETWEEN 0 AND 1),
        camera TEXT NOT NULL DEFAULT 'chase' CHECK(camera IN ('chase','close','hood')),
        show_fps INTEGER NOT NULL DEFAULT 1 CHECK(show_fps IN (0,1)),
        adaptive_quality INTEGER NOT NULL DEFAULT 1 CHECK(adaptive_quality IN (0,1)),
        assist_steer INTEGER NOT NULL DEFAULT 0 CHECK(assist_steer IN (0,1)),
        assist_traction INTEGER NOT NULL DEFAULT 1 CHECK(assist_traction IN (0,1)),
        assist_abs INTEGER NOT NULL DEFAULT 1 CHECK(assist_abs IN (0,1)),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE player_vehicles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        vehicle_id TEXT NOT NULL,
        paint TEXT NOT NULL DEFAULT '#e63946',
        finish TEXT NOT NULL DEFAULT 'metallic' CHECK(finish IN ('gloss','metallic','matte','chrome','carbon')),
        rim_color TEXT NOT NULL DEFAULT '#c0c7d0',
        caliper_color TEXT NOT NULL DEFAULT '#ff3b30',
        stripes INTEGER NOT NULL DEFAULT 0 CHECK(stripes IN (0,1)),
        is_selected INTEGER NOT NULL DEFAULT 0 CHECK(is_selected IN (0,1)),
        acquired_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(player_id, vehicle_id)
      );
      CREATE UNIQUE INDEX idx_vehicle_one_selected ON player_vehicles(player_id) WHERE is_selected = 1;

      CREATE TABLE vehicle_upgrades (
        player_id INTEGER NOT NULL,
        vehicle_id TEXT NOT NULL,
        engine INTEGER NOT NULL DEFAULT 0 CHECK(engine BETWEEN 0 AND 5),
        turbo INTEGER NOT NULL DEFAULT 0 CHECK(turbo BETWEEN 0 AND 5),
        gearbox INTEGER NOT NULL DEFAULT 0 CHECK(gearbox BETWEEN 0 AND 5),
        tires INTEGER NOT NULL DEFAULT 0 CHECK(tires BETWEEN 0 AND 5),
        brakes INTEGER NOT NULL DEFAULT 0 CHECK(brakes BETWEEN 0 AND 5),
        chassis INTEGER NOT NULL DEFAULT 0 CHECK(chassis BETWEEN 0 AND 5),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (player_id, vehicle_id),
        FOREIGN KEY (player_id, vehicle_id) REFERENCES player_vehicles(player_id, vehicle_id) ON DELETE CASCADE
      );

      CREATE TABLE unlocked_tracks (
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        track_id TEXT NOT NULL,
        unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (player_id, track_id)
      );

      CREATE TABLE career_progress (
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        event_id TEXT NOT NULL,
        championship_id TEXT NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)),
        best_position INTEGER,
        best_time_ms INTEGER,
        stars INTEGER NOT NULL DEFAULT 0 CHECK(stars BETWEEN 0 AND 3),
        attempts INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT,
        PRIMARY KEY (player_id, event_id)
      );

      CREATE TABLE championship_progress (
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        championship_id TEXT NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)),
        completed_at TEXT,
        PRIMARY KEY (player_id, championship_id)
      );

      CREATE TABLE achievements (
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        achievement_id TEXT NOT NULL,
        progress REAL NOT NULL DEFAULT 0,
        unlocked_at TEXT,
        PRIMARY KEY (player_id, achievement_id)
      );

      CREATE TABLE race_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        client_race_id TEXT NOT NULL UNIQUE,
        track_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        weather TEXT NOT NULL,
        laps INTEGER NOT NULL CHECK(laps >= 0),
        vehicle_id TEXT NOT NULL,
        event_id TEXT,
        position INTEGER NOT NULL CHECK(position >= 1),
        total_racers INTEGER NOT NULL CHECK(total_racers >= 1),
        total_time_ms INTEGER NOT NULL CHECK(total_time_ms > 0),
        best_lap_ms INTEGER,
        top_speed_kmh REAL NOT NULL DEFAULT 0,
        drift_m REAL NOT NULL DEFAULT 0,
        nitro_s REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL CHECK(status IN ('finished','eliminated','timeout','dnf')),
        rewards_credits INTEGER NOT NULL DEFAULT 0 CHECK(rewards_credits >= 0),
        rewards_xp INTEGER NOT NULL DEFAULT 0 CHECK(rewards_xp >= 0),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE race_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        race_id INTEGER NOT NULL REFERENCES race_history(id) ON DELETE CASCADE,
        racer_name TEXT NOT NULL,
        is_player INTEGER NOT NULL DEFAULT 0 CHECK(is_player IN (0,1)),
        vehicle_id TEXT,
        position INTEGER NOT NULL CHECK(position >= 1),
        total_time_ms INTEGER,
        best_lap_ms INTEGER,
        status TEXT NOT NULL DEFAULT 'finished'
      );

      CREATE TABLE personal_bests (
        player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        track_id TEXT NOT NULL,
        mode_group TEXT NOT NULL DEFAULT 'race',
        best_lap_ms INTEGER,
        best_total_ms INTEGER,
        vehicle_id TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (player_id, track_id, mode_group)
      );

      CREATE TABLE statistics (
        player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        races_completed INTEGER NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        podiums INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        total_distance_km REAL NOT NULL DEFAULT 0,
        total_drift_m REAL NOT NULL DEFAULT 0,
        total_nitro_s REAL NOT NULL DEFAULT 0,
        top_speed_kmh REAL NOT NULL DEFAULT 0,
        credits_earned INTEGER NOT NULL DEFAULT 0,
        legend_wins INTEGER NOT NULL DEFAULT 0,
        career_wins INTEGER NOT NULL DEFAULT 0,
        upgrades_installed INTEGER NOT NULL DEFAULT 0,
        play_time_s REAL NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE game_saves (
        player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
        save_version INTEGER NOT NULL DEFAULT 1,
        snapshot_json TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 2,
    name: 'query_indexes',
    up: `
      CREATE INDEX idx_race_history_player ON race_history(player_id, created_at DESC);
      CREATE INDEX idx_race_history_track ON race_history(player_id, track_id);
      CREATE INDEX idx_race_results_race ON race_results(race_id);
      CREATE INDEX idx_career_player ON career_progress(player_id, championship_id);
      CREATE INDEX idx_upgrades_vehicle ON vehicle_upgrades(player_id, vehicle_id);
    `,
  },
  {
    version: 3,
    name: 'race_rewards_breakdown',
    up: `
      ALTER TABLE race_history ADD COLUMN rewards_json TEXT;
    `,
  },
];

export function runMigrations(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  );`);
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  const insert = db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)');
  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    const tx = db.transaction(() => {
      db.exec(m.up);
      insert.run(m.version, m.name);
    });
    tx();
  }
  return MIGRATIONS.filter((m) => !applied.has(m.version)).map((m) => ({ version: m.version, name: m.name }));
}

export function currentSchemaVersion(db) {
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get();
  return row ? row.v : 0;
}

export function createDatabase(dbPath = DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  runMigrations(db);
  return db;
}

export { MIGRATIONS };
