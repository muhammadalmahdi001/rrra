// Sends the same requests to the real server and to the offline API and compares the answers,
// then checks restarts and storage failures. Run: npm run test:storage
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import initSqlJs from 'sql.js';
import { IDBFactory } from 'fake-indexeddb';
import { game, plugin } from '../../scripts/build-storage.mjs';

const androidDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const build = path.join(androidDir, 'build/test-storage');
fs.rmSync(build, { recursive: true, force: true });

// The real server runs from a copy, so nothing is installed into the game folder.
const ref = path.join(build, 'reference');
for (const name of ['server.js', 'server', 'shared', 'package.json']) {
  fs.cpSync(path.join(game, name), path.join(ref, name), { recursive: true });
}
execSync('npm install --omit=dev --no-audit --no-fund --no-package-lock', { cwd: ref, stdio: 'inherit' });

await esbuild.build({
  stdin: {
    contents: `export { createLocalApi } from './local-api.js'; export { setSqlJs } from './sqlite-adapter.js'; export { createIdbStorage } from './idb.js';`,
    resolveDir: path.join(androidDir, 'storage-src'),
  },
  outfile: path.join(build, 'local.mjs'), bundle: true, format: 'esm', platform: 'node',
  define: { 'process.env.DB_PATH': 'undefined' }, plugins: [plugin], logLevel: 'warning',
});
const { createLocalApi, setSqlJs, createIdbStorage } = await import(pathToFileURL(path.join(build, 'local.mjs')).href);
setSqlJs(await initSqlJs({ locateFile: (f) => createRequire(import.meta.url).resolve(`sql.js/dist/${f}`) }));

const memory = () => ({
  bytes: null, previous: null, failLoad: false, failSave: false, saves: 0,
  async loadPrevious() { return this.previous; },
  async restorePrevious() { this.bytes = this.previous; },
  async load() { if (this.failLoad) throw new Error('read failed'); return this.bytes; },
  async save(b) { if (this.failSave) throw new Error('quota'); this.previous = this.bytes; this.bytes = b; this.saves++; },
});

const { createApp } = await import(pathToFileURL(path.join(ref, 'server.js')).href);
const catalog = await import(pathToFileURL(path.join(ref, 'shared/catalog.js')).href);
const server = await new Promise((done) => {
  const s = createApp({ dbPath: ':memory:' }).listen(0, '127.0.0.1', () => done(s));
});
const base = `http://127.0.0.1:${server.address().port}`;

const storage = memory();
let local = createLocalApi(storage);

const send = async (method, url, body, playerId = 1) => {
  const headers = { 'x-player-id': String(playerId), ...(body && { 'content-type': 'application/json' }) };
  const text = body && JSON.stringify({ playerId, ...body });
  const real = await fetch(base + url, { method, headers, body: text });
  const mine = await local.request({ method, url, headers, body: text });
  return { real: { status: real.status, data: await real.json() }, mine };
};
const normalise = (v) => JSON.parse(JSON.stringify(v)
  .replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?Z?/g, 'TIME')
  .replace(/"engine":"(better-sqlite3|sql\.js)"/, '"engine":"DB"'));
let checks = 0;
const same = async (...args) => {
  const { real, mine } = await send(...args);
  assert.deepEqual(normalise(mine), normalise(real), `${args[0]} ${args[1]} ${JSON.stringify(args[2])}`);
  checks++;
  return mine;
};

const race = (over = {}) => ({
  clientRaceId: 'compare-race-0001', trackId: 'meridian', mode: 'race', difficulty: 'rookie', weather: 'clear',
  laps: 2, vehicleId: 'falcon_gt', position: 1, totalRacers: 2, status: 'finished', totalTimeMs: 90000,
  lapTimes: [46000, 44000], topSpeedKph: 188.5, driftMeters: 120, nitroUsedSeconds: 4.2, ...over,
});

await same('GET', '/api/health');
await same('GET', '/api/bootstrap');
await same('POST', '/api/race/finish', race());
await same('POST', '/api/race/finish', race()); // duplicate
await same('POST', '/api/race/finish', race({ clientRaceId: 'bad' }));
await same('POST', '/api/race/finish', race({ clientRaceId: 'compare-race-0002', lapTimes: [10, 10] }));
await same('POST', '/api/race/finish', race({ clientRaceId: 'compare-race-0002' }), 2); // second player
await same('POST', '/api/race/finish', race(), 2); // id belongs to player 1

// Career: play events in order, so progress, championship bonuses and unlocks are compared.
for (const [i, e] of catalog.CAREER_EVENTS.slice(0, 6).entries()) {
  const lapTimes = Array.from({ length: e.laps }, () => 70000);
  await same('POST', '/api/race/finish', race({
    clientRaceId: `compare-career-${i}`, eventId: e.id, trackId: e.trackId, mode: e.mode,
    difficulty: e.difficulty, weather: e.weather, laps: e.laps, totalRacers: e.opponents + 1,
    lapTimes, totalTimeMs: 70000 * Math.max(e.laps, 1),
  }));
}
for (let i = 0; i < 20; i++) {
  await same('POST', '/api/race/finish', race({ clientRaceId: `compare-grind-${i}`, difficulty: 'legend' }));
}
for (const v of Object.keys(catalog.VEHICLE_BY_ID)) await same('POST', '/api/garage/buy', { vehicleId: v });
await same('POST', '/api/garage/buy', { vehicleId: 'nope' });
for (const c of catalog.UPGRADE_COMPONENTS) await same('POST', '/api/garage/upgrade', { vehicleId: 'falcon_gt', component: c.id });
await same('POST', '/api/garage/upgrade', { vehicleId: 'falcon_gt', component: 'wings' });
await same('POST', '/api/garage/customize', { vehicleId: 'falcon_gt', customization: { paint: '#00FF00', finish: 'matte', stripes: true } });
for (const v of Object.keys(catalog.VEHICLE_BY_ID)) await same('POST', '/api/garage/select', { vehicleId: v });
for (const t of Object.keys(catalog.TRACK_BY_ID)) await same('POST', '/api/tracks/unlock', { trackId: t });
await same('POST', '/api/settings', { settings: { quality: 'low', camera: 'hood', masterVolume: 0.3, assistSteer: 0.65 } });
await same('POST', '/api/profile/rename', { name: '<Silas>' });
await same('POST', '/api/profile/rename', { name: 'x' });
await same('GET', '/api/save');
await same('GET', '/api/nothing');
const before = (await same('GET', '/api/bootstrap')).data.state;

const get = async () => (await local.request({ method: 'GET', url: '/api/bootstrap' })).data;
const post = (url, body) => local.request({ method: 'POST', url, body: JSON.stringify(body) });

// Progress survives a restart.
local = createLocalApi(storage);
assert.deepEqual((await get()).state, before);

// Bumper camera (offline only) survives a restart and can be changed back.
await post('/api/settings', { settings: { camera: 'bumper' } });
local = createLocalApi(storage);
assert.equal((await get()).state.settings.camera, 'bumper');
await post('/api/settings', { settings: { camera: 'close' } });
assert.equal((await get()).state.settings.camera, 'close');

// A failed save is reported and leaves no unsaved progress behind.
const credits = (await get()).state.player.credits;
storage.failSave = true;
const failed = await post('/api/race/finish', race({ clientRaceId: 'compare-failed-save' }));
assert.equal(failed.status, 507);
storage.failSave = false;
assert.equal((await get()).state.player.credits, credits);

// A failed or damaged load never replaces the save, and a later attempt recovers.
const good = storage.bytes;
storage.failLoad = true;
local = createLocalApi(storage);
assert.equal((await local.request({ method: 'GET', url: '/api/bootstrap' })).status, 503);
assert.equal(storage.bytes, good);
storage.failLoad = false;
assert.equal((await get()).state.player.credits, credits);
const damaged = new Uint8Array(4096).fill(7);
storage.bytes = damaged;
storage.previous = null; // nothing to fall back on
local = createLocalApi(storage);
assert.equal((await local.request({ method: 'GET', url: '/api/bootstrap' })).status, 503);
assert.equal(storage.bytes, damaged);

// A plain restart writes nothing.
storage.bytes = good;
const saves = storage.saves;
local = createLocalApi(storage);
await get();
assert.equal(storage.saves, saves);

// The real IndexedDB code: a damaged save is kept aside and the copy before it is restored.
const disk = createIdbStorage(new IDBFactory());
const boot = () => { local = createLocalApi(disk); return get(); };
await boot();
await post('/api/profile/rename', { name: 'First' });
await post('/api/profile/rename', { name: 'Second' });
assert.equal((await boot()).state.player.name, 'Second');
for (const bad of [damaged, (await disk.load()).slice(0, 8192), 'text']) {
  await disk.save(bad); // "previous" becomes the last good copy
  assert.equal((await boot()).state.player.name, 'Second');
  await post('/api/profile/rename', { name: 'Second' });
}

server.close();
console.log(`Offline storage OK: ${checks} responses match the real server; restart and failure checks passed.`);
