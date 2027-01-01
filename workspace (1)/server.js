// APEX VELOCITY — Node.js server: static frontend + SQLite-backed REST API.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase, DEFAULT_DB_PATH, currentSchemaVersion } from './server/db.js';
import * as store from './server/store.js';
import { mountStunts } from './server/stunts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

export function createApp({ dbPath = DEFAULT_DB_PATH, db: injectedDb } = {}) {
  const db = injectedDb || createDatabase(dbPath);
  store.ensurePlayer(db, 1);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const getPlayerId = (req) => {
    const raw = req.query.playerId || (req.body && req.body.playerId) || req.get('x-player-id') || 1;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= 8 ? n : 1;
  };
  const ok = (res, data) => res.json({ ok: true, ...data });

  // Lightweight request log for API mutations
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET') {
      res.on('finish', () => {
        if (res.statusCode >= 400) console.warn(`[api] ${req.method} ${req.originalUrl} -> ${res.statusCode}`);
      });
    }
    next();
  });

  app.get('/api/health', (req, res) => {
    const row = db.prepare('SELECT COUNT(*) AS players FROM players').get();
    ok(res, {
      status: 'healthy', database: 'sqlite', engine: 'better-sqlite3',
      schemaVersion: currentSchemaVersion(db), players: row.players,
      serverTime: new Date().toISOString(),
    });
  });

  app.get('/api/bootstrap', (req, res) => {
    const playerId = getPlayerId(req);
    store.ensurePlayer(db, playerId);
    ok(res, { state: store.getState(db, playerId) });
  });

  app.post('/api/race/finish', (req, res) => {
    const playerId = getPlayerId(req);
    const result = store.finishRace(db, playerId, req.body || {});
    ok(res, result);
  });

  app.post('/api/garage/buy', (req, res) => {
    const playerId = getPlayerId(req);
    ok(res, store.buyVehicle(db, playerId, req.body?.vehicleId));
  });

  app.post('/api/garage/upgrade', (req, res) => {
    const playerId = getPlayerId(req);
    ok(res, store.upgradeVehicle(db, playerId, req.body?.vehicleId, req.body?.component));
  });

  app.post('/api/garage/customize', (req, res) => {
    const playerId = getPlayerId(req);
    ok(res, store.customizeVehicle(db, playerId, req.body?.vehicleId, req.body?.customization || {}));
  });

  app.post('/api/garage/select', (req, res) => {
    const playerId = getPlayerId(req);
    ok(res, store.selectVehicle(db, playerId, req.body?.vehicleId));
  });

  app.post('/api/tracks/unlock', (req, res) => {
    const playerId = getPlayerId(req);
    ok(res, store.unlockTrack(db, playerId, req.body?.trackId));
  });

  app.post('/api/settings', (req, res) => {
    const playerId = getPlayerId(req);
    ok(res, store.updateSettings(db, playerId, req.body?.settings || req.body || {}));
  });

  app.post('/api/profile/rename', (req, res) => {
    const playerId = getPlayerId(req);
    ok(res, store.renamePlayer(db, playerId, req.body?.name));
  });

  app.get('/api/save', (req, res) => {
    const playerId = getPlayerId(req);
    const snapshot = store.readSave(db, playerId);
    if (!snapshot) throw new store.ApiError(404, 'No save snapshot found');
    ok(res, { save: snapshot });
  });

  mountStunts(app, db, getPlayerId);

  // API 404 + error handler
  app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'API endpoint not found' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error('[api error]', err);
    res.status(status).json({ ok: false, error: err.status && err.status < 500 ? err.message : (status >= 500 ? 'Internal server error' : err.message) });
  });
  // Express 4 does not catch async errors automatically but all our handlers are synchronous.

  // Static frontend
  const publicDir = path.join(__dirname, 'public');
  app.use('/shared', express.static(path.join(__dirname, 'shared'), { etag: true, maxAge: 0 }));
  app.use('/vendor/rapier', express.static(path.join(__dirname, 'node_modules/@dimforge/rapier3d-compat')));
  app.use(express.static(publicDir, { etag: true, maxAge: 0, extensions: ['html'] }));

  app.locals.db = db;
  return app;
}

if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const app = createApp();
  const server = app.listen(port, host, () => {
    console.log(`\n  APEX VELOCITY server running`);
    console.log(`  → http://localhost:${port}`);
    console.log(`  → SQLite database: ${DEFAULT_DB_PATH}`);
    console.log(`  → Schema version: ${currentSchemaVersion(app.locals.db)}\n`);
  });
  server.on('error', (err) => {
    console.error('Server failed to start:', err.message);
    process.exit(1);
  });
  const shutdown = () => {
    server.close(() => { try { app.locals.db.close(); } catch { /* ignore */ } process.exit(0); });
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
