// The routes of server.js, answered inside the app. Keep in step with server.js.
import Database from './sqlite-adapter.js';
import { runMigrations, currentSchemaVersion } from 'game/server/db.js';
import * as store from 'game/server/store.js';

const BODY_LIMIT = 256 * 1024;

const routes = {
  'GET /api/health': (db) => ({
    status: 'healthy', database: 'sqlite', engine: 'sql.js',
    schemaVersion: currentSchemaVersion(db),
    players: db.prepare('SELECT COUNT(*) AS players FROM players').get().players,
    serverTime: new Date().toISOString(),
  }),
  'GET /api/bootstrap': (db, id) => {
    store.ensurePlayer(db, id);
    return { state: store.getState(db, id) };
  },
  'POST /api/race/finish': (db, id, body) => store.finishRace(db, id, body),
  'POST /api/garage/buy': (db, id, body) => store.buyVehicle(db, id, body.vehicleId),
  'POST /api/garage/upgrade': (db, id, body) => store.upgradeVehicle(db, id, body.vehicleId, body.component),
  'POST /api/garage/customize': (db, id, body) => store.customizeVehicle(db, id, body.vehicleId, body.customization || {}),
  'POST /api/garage/select': (db, id, body) => store.selectVehicle(db, id, body.vehicleId),
  'POST /api/tracks/unlock': (db, id, body) => store.unlockTrack(db, id, body.trackId),
  'POST /api/settings': (db, id, body) => {
    const patch = body.settings || body;
    const result = store.updateSettings(db, id, patch);
    rememberCamera(db, id, patch.camera);
    return result;
  },
  'POST /api/profile/rename': (db, id, body) => store.renamePlayer(db, id, body.name),
  'GET /api/save': (db, id) => {
    const save = store.readSave(db, id);
    if (!save) throw new store.ApiError(404, 'No save snapshot found');
    return { save };
  },
};

// Android-only fix: the menu offers a "bumper" camera that the game's schema rejects,
// so it is remembered in a separate table and applied to the returned state.
function rememberCamera(db, id, camera) {
  if (camera === 'bumper') db.prepare('INSERT OR IGNORE INTO android_bumper_camera (player_id) VALUES (?)').run(id);
  else if (['chase', 'close', 'hood'].includes(camera)) db.prepare('DELETE FROM android_bumper_camera WHERE player_id = ?').run(id);
}

function applyCamera(db, id, result) {
  if (result.state && db.prepare('SELECT 1 AS found FROM android_bumper_camera WHERE player_id = ?').get(id)) {
    result.state.settings.camera = 'bumper';
  }
  return result;
}

const DAMAGED = /not a database|malformed|unsupported file format|damaged save/i;

function openDatabase(bytes) {
  if (bytes !== null && !(bytes instanceof Uint8Array && bytes.length)) throw new Error('damaged save: not a database file');
  const db = new Database(bytes);
  try {
    if (bytes) {
      const check = db.prepare('PRAGMA quick_check').get();
      if (check.quick_check !== 'ok') throw new Error(`damaged save: ${check.quick_check}`);
    }
    runMigrations(db);
    db.exec('CREATE TABLE IF NOT EXISTS android_bumper_camera (player_id INTEGER PRIMARY KEY)');
    store.ensurePlayer(db, 1);
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}

/**
 * storage: load() and loadPrevious() give the saved bytes or null, save(bytes) keeps the old copy as
 * "previous", restorePrevious() sets the damaged copy aside and makes "previous" current.
 */
export function createLocalApi(storage) {
  let db = null;
  let queue = Promise.resolve();

  const persist = () => storage.save(db.export());

  // Only a damaged file falls back to the previous copy. Any other failure leaves storage alone.
  async function read() {
    const bytes = await storage.load();
    try {
      return { bytes, db: openDatabase(bytes) };
    } catch (err) {
      if (!DAMAGED.test(err.message)) throw err;
      const previous = await storage.loadPrevious();
      if (!previous) throw err;
      const restored = openDatabase(previous);
      try {
        await storage.restorePrevious();
      } catch (restoreError) {
        restored.close();
        throw restoreError;
      }
      console.warn('[storage] damaged save set aside, previous copy restored', err);
      return { bytes: previous, db: restored };
    }
  }

  // A failed load throws and is retried on the next request. It never creates a new save over it.
  async function open() {
    if (db) return;
    const opened = await read();
    db = opened.db;
    // Write only a new or changed database, so a plain restart keeps the older copy.
    if (opened.bytes !== null && db.totalChanges() === 0) return;
    try {
      await persist();
    } catch (err) {
      db.close();
      db = null;
      throw err;
    }
  }

  async function handle({ method, url, headers = {}, body }) {
    const { pathname, searchParams } = new URL(url, 'http://app');
    try {
      await open();
    } catch (err) {
      console.error('[storage] cannot open the save', err);
      return { status: 503, data: { ok: false, error: 'Could not open your saved game. It has not been changed. Restart the app.' } };
    }
    try {
      if (body && new TextEncoder().encode(body).length > BODY_LIMIT) return fail(413, 'request entity too large');
      let parsed = {};
      if (body) {
        try { parsed = JSON.parse(body) || {}; } catch (err) { return fail(400, err.message); }
      }
      const route = routes[`${method} ${pathname}`];
      if (!route) return fail(404, 'API endpoint not found');
      const raw = searchParams.get('playerId') || parsed.playerId || headers['x-player-id'] || 1;
      const n = Number(raw);
      const id = Number.isInteger(n) && n >= 1 && n <= 8 ? n : 1;

      const before = db.totalChanges();
      let result;
      try {
        result = applyCamera(db, id, route(db, id, parsed));
      } finally {
        // Save whatever changed, so memory and disk stay the same.
        if (db.totalChanges() !== before) {
          try {
            await persist();
          } catch (err) {
            // Drop the unsaved copy; the next request reads what is on disk.
            db.close();
            db = null;
            throw Object.assign(new Error('Could not save your progress. Check free space on the phone.'), { storage: true, cause: err });
          }
        }
      }
      return { status: 200, data: { ok: true, ...result } };
    } catch (err) {
      if (err.storage) { console.error('[storage]', err.cause); return fail(507, err.message); }
      const status = err.status || 500;
      if (status >= 500) console.error('[api error]', err);
      return fail(status, status >= 500 ? 'Internal server error' : err.message);
    }
  }

  const fail = (status, error) => ({ status, data: { ok: false, error } });

  return {
    // One request at a time, so a save never captures half of another request.
    request(req) {
      const next = queue.then(() => handle(req));
      queue = next.catch(() => {});
      return next;
    },
  };
}
