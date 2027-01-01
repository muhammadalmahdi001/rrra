// Stunt scores: storage, leaderboard, career totals and awards.
import { TRACKS } from '../shared/catalog.js';
import { ApiError } from './store.js';

const LIMITS = { score: 500000, nearMisses: 500, overtakes: 100, smashes: 1000, maxCombo: 5, airtime: 30 };

export const AWARDS = [
  { id: 'threader', name: 'Needle Threader', detail: '25 near misses', field: 'nearMisses', goal: 25 },
  { id: 'daredevil', name: 'Daredevil', detail: '250 near misses', field: 'nearMisses', goal: 250 },
  { id: 'hunter', name: 'Hunter', detail: '50 overtakes', field: 'overtakes', goal: 50 },
  { id: 'wrecker', name: 'Wrecker', detail: '200 objects smashed', field: 'smashes', goal: 200 },
  { id: 'chain', name: 'Chain Reaction', detail: 'Reach a x5 combo', field: 'bestCombo', goal: 5 },
  { id: 'flyer', name: 'Frequent Flyer', detail: '2 seconds of air in one jump', field: 'bestAirtime', goal: 2 },
  { id: 'showman', name: 'Showman', detail: '100,000 total stunt points', field: 'totalScore', goal: 100000 },
];

export function initStunts(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stunt_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      run_id TEXT NOT NULL,
      track_id TEXT NOT NULL,
      score INTEGER NOT NULL,
      near_misses INTEGER NOT NULL,
      overtakes INTEGER NOT NULL,
      smashes INTEGER NOT NULL,
      max_combo INTEGER NOT NULL,
      airtime REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(player_id, run_id)
    );
    CREATE INDEX IF NOT EXISTS idx_stunt_track ON stunt_runs(track_id, score DESC);
  `);
}

function number(payload, name) {
  const value = Number(payload[name] ?? 0);
  if (!Number.isFinite(value) || value < 0 || value > LIMITS[name]) throw new ApiError(400, `Invalid ${name}`);
  return name === 'airtime' ? value : Math.round(value);
}

export function totals(db, playerId) {
  return db
    .prepare(
      `SELECT COUNT(*) AS runs, COALESCE(SUM(score), 0) AS totalScore, COALESCE(SUM(near_misses), 0) AS nearMisses,
        COALESCE(SUM(overtakes), 0) AS overtakes, COALESCE(SUM(smashes), 0) AS smashes,
        COALESCE(MAX(max_combo), 0) AS bestCombo, COALESCE(MAX(airtime), 0) AS bestAirtime
       FROM stunt_runs WHERE player_id = ?`,
    )
    .get(playerId);
}

export function awards(stats) {
  return AWARDS.map(({ field, goal, ...award }) => ({
    ...award,
    progress: Math.min(1, stats[field] / goal),
    earned: stats[field] >= goal,
  }));
}

export function leaderboard(db, trackId) {
  return db
    .prepare(
      `SELECT p.name, MAX(s.score) AS score FROM stunt_runs s JOIN players p ON p.id = s.player_id
       WHERE s.track_id = ? GROUP BY s.player_id ORDER BY score DESC, p.name LIMIT 8`,
    )
    .all(trackId);
}

export function recordRun(db, playerId, payload) {
  const runId = String(payload.runId || '');
  if (!/^[\w-]{8,64}$/.test(runId)) throw new ApiError(400, 'Invalid runId');
  if (!TRACKS.some((t) => t.id === payload.trackId)) throw new ApiError(400, 'Unknown track');
  const values = ['score', 'nearMisses', 'overtakes', 'smashes', 'maxCombo', 'airtime'].map((n) => number(payload, n));
  const earnedBefore = new Set(awards(totals(db, playerId)).filter((a) => a.earned).map((a) => a.id));
  // A repeated submission of the same run is ignored.
  db.prepare(
    `INSERT OR IGNORE INTO stunt_runs
      (player_id, run_id, track_id, score, near_misses, overtakes, smashes, max_combo, airtime)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(playerId, runId, payload.trackId, ...values);
  return { newAwards: awards(totals(db, playerId)).filter((a) => a.earned && !earnedBefore.has(a.id)) };
}

/** Registers the routes. Call before the API 404 handler. */
export function mountStunts(app, db, getPlayerId) {
  initStunts(db);
  app.post('/api/stunts', (req, res) => {
    res.json({ ok: true, ...recordRun(db, getPlayerId(req), req.body || {}) });
  });
  app.get('/api/stunts', (req, res) => {
    const stats = totals(db, getPlayerId(req));
    const boards = Object.fromEntries(TRACKS.map((t) => [t.id, leaderboard(db, t.id)]));
    res.json({ ok: true, totals: stats, awards: awards(stats), boards });
  });
}
