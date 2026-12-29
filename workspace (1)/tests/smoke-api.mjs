// API + SQLite persistence smoke test (runs without a browser).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.js';
import { createDatabase, MIGRATIONS, runMigrations } from '../server/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP = path.join(__dirname, '.tmp-smoke.db');
for (const f of [TMP, TMP + '-wal', TMP + '-shm']) { try { fs.unlinkSync(f); } catch { /* ignore */ } }

let pass = 0, fail = 0;
const assert = (cond, msg) => { if (cond) { pass++; } else { fail++; console.error('  ✗ FAIL:', msg); } };
const app = createApp({ dbPath: TMP });
const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
async function api(method, url, body) {
  const res = await fetch(base + url, {
    method, headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null; try { json = await res.json(); } catch { /* ignore */ }
  return { status: res.status, json };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  // 1. Health + migrations
  {
    const r = await api('GET', '/api/health');
    assert(r.status === 200 && r.json.database === 'sqlite' && r.json.schemaVersion === 3, 'health/schema v3');
    const db = app.locals.db;
    const migs = db.prepare('SELECT * FROM schema_migrations ORDER BY version').all();
    assert(migs.length === 3 && migs[0].name === 'initial_schema', '3 migrations applied');
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name);
    for (const t of ['players', 'player_settings', 'player_vehicles', 'vehicle_upgrades', 'race_history', 'race_results', 'career_progress', 'championship_progress', 'unlocked_tracks', 'achievements', 'personal_bests', 'statistics', 'game_saves']) {
      assert(tables.includes(t), `table exists: ${t}`);
    }
  }

  // 2. Fresh profile
  let state;
  {
    const r = await api('GET', '/api/bootstrap');
    state = r.json.state;
    assert(state.player.credits === 25000 && state.player.level === 1, 'fresh player credits/level');
    assert(state.vehicles.length === 1 && state.vehicles[0].vehicleId === 'falcon_gt' && state.vehicles[0].selected, 'starter vehicle owned+selected');
    assert(state.unlockedTracks.length === 3, '3 free tracks unlocked');
    assert(state.settings.quality === 'high', 'default settings');
  }

  // 3. Quick race + rewards + idempotency
  {
    const cid = 'smoke-quick-race-0001';
    const payload = {
      clientRaceId: cid, trackId: 'meridian', mode: 'race', difficulty: 'rookie', weather: 'clear', laps: 2,
      vehicleId: 'falcon_gt', position: 1, totalRacers: 2, status: 'finished',
      totalTimeMs: 90000, bestLapMs: 44000, lapTimes: [46000, 44000], topSpeedKph: 188.5, driftMeters: 120, nitroUsedSeconds: 4.2,
      racers: [
        { name: 'You', isPlayer: true, vehicleId: 'falcon_gt', position: 1, totalTimeMs: 90000, bestLapMs: 44000, status: 'finished' },
        { name: 'K. Sato #9', isPlayer: false, vehicleId: 'kestrel_r', position: 2, totalTimeMs: 91500, bestLapMs: 45000, status: 'finished' },
      ],
    };
    const r = await api('POST', '/api/race/finish', payload);
    assert(r.status === 200 && r.json.ok && !r.json.duplicate, 'quick race saved');
    assert(r.json.rewards.raceCredits > 0 && r.json.rewards.xp > 0, 'quick race rewards > 0');
    const creditsAfter = r.json.state.player.credits;
    assert(creditsAfter > 25000, 'credits increased');
    assert(r.json.state.stats.racesCompleted === 1 && r.json.state.stats.wins === 1, 'stats updated (1 race, 1 win)');
    assert(r.json.state.personalBests.some((p) => p.trackId === 'meridian' && p.bestLapMs === 44000), 'personal best stored');
    assert(r.json.state.achievements.find((a) => a.id === 'first_blood').unlockedAt, 'first_blood achievement unlocked');
    assert(r.json.state.history.length === 1, 'race history recorded');
    assert(r.json.state.save && r.json.state.save.bytes > 100, 'game save snapshot updated');
    const db = app.locals.db;
    const results = db.prepare('SELECT * FROM race_results WHERE race_id = ?').all(r.json.raceId);
    assert(results.length === 2, 'race results rows stored');
    // duplicate submission must not pay twice
    const dup = await api('POST', '/api/race/finish', payload);
    assert(dup.status === 200 && dup.json.duplicate === true, 'duplicate flagged');
    assert(dup.json.state.player.credits === creditsAfter, 'duplicate pays no extra credits');
    assert(dup.json.state.history.length === 1, 'duplicate adds no history row');
    // implausible time rejected
    const cheat = await api('POST', '/api/race/finish', { ...payload, clientRaceId: 'smoke-cheat-race-0002', lapTimes: [2000, 2000], bestLapMs: 2000, totalTimeMs: 4000 });
    assert(cheat.status === 400, 'implausible lap time rejected');
  }

  // 4. Locked career event rejected
  {
    const r = await api('POST', '/api/race/finish', {
      clientRaceId: 'smoke-locked-event-001', trackId: 'velocita', mode: 'race', difficulty: 'rookie', weather: 'overcast',
      laps: 3, vehicleId: 'falcon_gt', eventId: 'r2', position: 1, totalRacers: 8, status: 'finished',
      totalTimeMs: 200000, bestLapMs: 66000, lapTimes: [67000, 67000, 66000],
    });
    assert(r.status === 403, 'locked career event rejected');
  }

  // 5. Career rookie championship playthrough
  let careerCredits;
  {
    const events = [
      { id: 'r1', cid: 'race', times: [46000, 43000, 43000] },
      { id: 'r2', cid: 'race', times: [66000, 65000, 65000] },
      { id: 'r3', cid: 'checkpoint', times: [50000, 49000] },
      { id: 'r4', cid: 'race', times: [66000, 65000, 65000, 64000] },
    ];
    for (const e of events) {
      const event = (await import('../shared/catalog.js')).EVENT_BY_ID[e.id];
      const total = e.times.reduce((a, b) => a + b, 0);
      const r = await api('POST', '/api/race/finish', {
        clientRaceId: 'smoke-career-' + e.id + '-1', trackId: event.trackId, mode: event.mode, difficulty: event.difficulty,
        weather: event.weather, laps: event.laps, vehicleId: 'falcon_gt', eventId: event.id, position: 1, totalRacers: event.opponents + 1,
        status: 'finished', totalTimeMs: total + 500, bestLapMs: Math.min(...e.times), lapTimes: e.times, topSpeedKph: 195, driftMeters: 50, nitroUsedSeconds: 3,
        racers: [{ name: 'You', isPlayer: true, vehicleId: 'falcon_gt', position: 1, totalTimeMs: total + 500, bestLapMs: Math.min(...e.times), status: 'finished' }],
      });
      assert(r.status === 200, `career ${e.id} accepted (${r.status} ${r.json?.error || ''})`);
      if (r.status === 200) {
        assert(r.json.rewards.firstClear === true, `career ${e.id} first clear`);
        assert(r.json.state.career[e.id].completed === true, `career ${e.id} persisted`);
        if (e.id === 'r4') {
          assert(r.json.rewards.championshipCompleted && r.json.rewards.championshipCompleted.id === 'rookie', 'rookie championship completed');
          assert(r.json.rewards.unlockedTrack === 'alpine', 'alpine unlocked by championship');
          assert(r.json.rewards.championshipBonus === 15000, 'championship bonus awarded');
          careerCredits = r.json.state.player.credits;
        }
      }
    }
    const r = await api('POST', '/api/race/finish', {
      clientRaceId: 'smoke-career-r1-again', trackId: 'meridian', mode: 'race', difficulty: 'rookie', weather: 'clear', laps: 3,
      vehicleId: 'falcon_gt', eventId: 'r1', position: 1, totalRacers: 8, status: 'finished', totalTimeMs: 140000,
      bestLapMs: 45000, lapTimes: [47000, 47000, 45000],
    });
    assert(r.status === 200 && r.json.rewards.firstClear === false && r.json.rewards.breakdown.replayMult === 0.35, 'career replay reduced reward, no duplicate bonus');
  }

  // 6. Garage: buy, upgrade, customize, select
  {
    const buy = await api('POST', '/api/garage/buy', { vehicleId: 'kestrel_r' });
    assert(buy.status === 200 && buy.json.state.vehicles.some((v) => v.vehicleId === 'kestrel_r'), 'buy kestrel_r (credits=' + (buy.json.state?.player?.credits) + ' before=' + careerCredits + ')');
    const double = await api('POST', '/api/garage/buy', { vehicleId: 'kestrel_r' });
    assert(double.status === 409, 'double purchase blocked');
    const up = await api('POST', '/api/garage/upgrade', { vehicleId: 'kestrel_r', component: 'engine' });
    assert(up.status === 200 && up.json.level === 1, 'upgrade engine to level 1');
    assert(up.json.state.vehicles.find((v) => v.vehicleId === 'kestrel_r').pr > buy.json.state.vehicles.find((v) => v.vehicleId === 'kestrel_r').pr, 'upgrade increases PR');
    const bad = await api('POST', '/api/garage/upgrade', { vehicleId: 'kestrel_r', component: 'warpdrive' });
    assert(bad.status === 400, 'invalid upgrade component rejected');
    const notOwned = await api('POST', '/api/garage/upgrade', { vehicleId: 'valkyrie_zero', component: 'engine' });
    assert(notOwned.status === 403, 'upgrade unowned car rejected');
    const custom = await api('POST', '/api/garage/customize', { vehicleId: 'kestrel_r', customization: { paint: '#00e5ff', finish: 'chrome', rimColor: '#111318', caliperColor: '#ffe600', stripes: true } });
    assert(custom.status === 200 && custom.json.state.vehicles.find((v) => v.vehicleId === 'kestrel_r').paint === '#00e5ff', 'custom paint saved');
    const sel = await api('POST', '/api/garage/select', { vehicleId: 'kestrel_r' });
    assert(sel.status === 200 && sel.json.state.selectedVehicleId === 'kestrel_r', 'vehicle selected');
    const countSel = app.locals.db.prepare('SELECT COUNT(*) AS c FROM player_vehicles WHERE player_id = 1 AND is_selected = 1').get().c;
    assert(countSel === 1, 'exactly one selected vehicle');
  }

  // 7. Track unlock via credits + settings + rename
  {
    const st = await api('POST', '/api/tracks/unlock', { trackId: 'mesa' });
    // career credits may or may not cover 60k; either success or clean 400
    assert(st.status === 200 || (st.status === 400 && /Not enough credits/.test(st.json.error)), 'track unlock purchase handled');
    const set = await api('POST', '/api/settings', { settings: { quality: 'ultra', masterVolume: 0.5, musicVolume: 0.2, sfxVolume: 0.9, camera: 'hood', showFps: false, adaptiveQuality: true, assistSteer: true, assistTraction: false, assistAbs: true } });
    assert(set.status === 200 && set.json.state.settings.quality === 'ultra' && set.json.state.settings.camera === 'hood' && set.json.state.settings.assistSteer === true, 'settings persisted');
    const ren = await api('POST', '/api/profile/rename', { name: 'Apex Tester' });
    assert(ren.status === 200 && ren.json.state.player.name === 'Apex Tester', 'rename persisted');
    const badSet = await api('POST', '/api/settings', { settings: { quality: 'potato', masterVolume: 99 } });
    assert(badSet.status === 200 && ['low', 'medium', 'high', 'ultra'].includes(badSet.json.state.settings.quality) && badSet.json.state.settings.masterVolume <= 1, 'invalid settings sanitized');
  }

  // 8. Persistence across restart
  {
    const before = (await api('GET', '/api/bootstrap')).json.state;
    await new Promise((resolve) => server.close(resolve));
    app.locals.db.close();
    const app2 = createApp({ dbPath: TMP });
    const server2 = await new Promise((resolve) => { const s = app2.listen(0, '127.0.0.1', () => resolve(s)); });
    const res = await fetch(`http://127.0.0.1:${server2.address().port}/api/bootstrap`);
    const after = (await res.json()).state;
    assert(after.player.name === 'Apex Tester', 'name persisted across restart');
    assert(after.player.credits === before.player.credits && after.player.xp === before.player.xp, 'credits/xp persisted across restart');
    assert(after.vehicles.length === before.vehicles.length, 'vehicles persisted across restart');
    assert(after.career.r4?.completed === true && after.championships.rookie?.completed === true, 'career persisted across restart');
    assert(after.unlockedTracks.includes('alpine'), 'track unlock persisted across restart');
    assert(after.settings.quality === 'ultra', 'settings persisted across restart');
    assert(after.stats.racesCompleted === before.stats.racesCompleted && after.stats.wins === before.stats.wins, 'stats persisted across restart');
    // Reopen with migrations already applied should be a no-op
    const reapplied = runMigrations(app2.locals.db);
    assert(reapplied.length === 0, 'migrations idempotent');
    await new Promise((resolve) => server2.close(resolve));
    app2.locals.db.close();
  }

  // 9. Migration from scratch on a fresh DB
  {
    const db2 = createDatabase(':memory:');
    assert(db2.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v === MIGRATIONS[MIGRATIONS.length - 1].version, 'fresh in-memory DB migrated to latest');
    db2.close();
  }
} catch (err) {
  console.error('Smoke test crashed:', err);
  fail++;
} finally {
  try { await new Promise((resolve) => server.close(resolve)); } catch { /* already closed */ }
  try { app.locals.db.close(); } catch { /* already closed */ }
  for (const f of [TMP, TMP + '-wal', TMP + '-shm']) { try { fs.unlinkSync(f); } catch { /* ignore */ } }
}
console.log(`\nAPI smoke tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
