// Game entry point: menus, race loop and persistence.
import * as THREE from 'three';
import {
  VEHICLES, TRACKS, TRACK_BY_ID, VEHICLE_BY_ID, RACE_MODES, DIFFICULTIES, WEATHER,
  UPGRADE_COMPONENTS, PAINT_COLORS, EVENT_BY_ID, GAME,
} from '../shared/catalog.js';
import { CAMERA_MODES } from './config.js';
import { GameStore } from './state/Store.js';
import { Input } from './input/Input.js';
import { h, clear, toast, openLayer, fmtLap, fmtTime, fmtCredits } from './ui/dom.js';
import { Hud } from './ui/Hud.js';
import { TrackGeometry } from './race/TrackGeometry.js';
import { RaceSimulation } from './race/RaceSimulation.js';
import { normalizeRaceConfig, buildSimulationOptions } from './race/RaceSetup.js';
import { buildRacingLine } from './ai/RaceLine.js';
import { RenderPipeline } from './engine/Renderer.js';
import { buildTrackWorld } from './engine/TrackBuilder.js';
import { VehicleVisual } from './engine/VehicleVisual.js';
import { Debris } from './engine/Debris.js';
import { CameraController } from './engine/CameraController.js';
import { ParticleFX } from './engine/Particles.js';
import { Showroom } from './engine/Showroom.js';
import { AudioEngine } from './audio/AudioEngine.js';

const STEP = 1 / 120;
const ui = document.getElementById('ui');
const store = new GameStore();
const input = new Input();
const audio = new AudioEngine();
const isTouch = matchMedia('(pointer: coarse)').matches;
let pipeline; let showroom; let hud;
let race = null;
let pauseLayer = null;
const choice = { trackId: 'meridian', mode: 'race', difficulty: 'rookie', weather: 'clear', laps: 3 };

const btn = (text, onclick, cls = '') => h('button', { class: `btn ${cls}`, text, onclick });
const card = (title, ...kids) => h('div', { class: 'card' }, title ? h('h3', { text: title }) : null, ...kids);
function page(title, ...kids) {
  clear(ui);
  ui.scrollTop = 0;
  ui.append(h('div', { class: 'pg' },
    h('div', { class: 'row' }, h('h2', { text: title, style: { flex: '1' } }),
      h('span', { class: 'chip gold', text: fmtCredits(store.credits) })),
    ...kids));
}
const back = () => btn('Back', menu, 'ghost');
function select(label, options, value, onchange) {
  const el = h('select', { onchange: (e) => onchange(e.target.value) },
    options.map(([v, t]) => h('option', { value: v, text: t, selected: String(v) === String(value) })));
  return h('label', { class: 'lbl2' }, h('div', { text: label }), el);
}

function menu() {
  const p = store.player;
  page(GAME.title,
    card(null, h('div', { text: `${p.name} · Level ${p.level} · ${VEHICLE_BY_ID[store.getSelectedSetup().vehicleId].name}` })),
    btn('Race', quick, 'primary big block'),
    btn('Career', career, 'big block'),
    btn('Garage', garage, 'big block'),
    btn('Settings', () => openSettings(), 'big block'),
    card('Controls', h('div', { text: 'Keyboard: WASD or arrows to drive, Space to drift, Shift for nitro, C for camera, Esc to pause. On a phone, use the on-screen buttons (landscape works best).' })));
}

function quick() {
  if (!store.isTrackUnlocked(choice.trackId)) choice.trackId = 'meridian';
  const track = TRACK_BY_ID[choice.trackId];
  if (!track.weather.includes(choice.weather)) choice.weather = track.weather[0];
  const modeDef = RACE_MODES[choice.mode];
  const set = (k) => (v) => { choice[k] = k === 'laps' ? Number(v) : v; quick(); };
  page('Race setup',
    card(null, h('div', { class: 'row' },
      select('Track', TRACKS.map((t) => [t.id, store.isTrackUnlocked(t.id) ? t.name : `${t.name} (locked)`]), choice.trackId, (v) => {
        if (store.isTrackUnlocked(v)) choice.trackId = v; else unlockPrompt(v);
        quick();
      }),
      select('Mode', Object.values(RACE_MODES).map((m) => [m.id, m.name]), choice.mode, set('mode')),
      select('Difficulty', Object.values(DIFFICULTIES).map((d) => [d.id, d.name]), choice.difficulty, set('difficulty')),
      select('Weather', track.weather.map((w) => [w, WEATHER[w].name]), choice.weather, set('weather')),
      (choice.mode === 'race' || choice.mode === 'time_trial')
        ? select('Laps', [1, 2, 3, 4, 5].map((n) => [n, String(n)]), choice.laps, set('laps')) : null)),
    card(null, h('div', { text: modeDef.desc })),
    btn('Start race', () => startRace({ ...choice, laps: (choice.mode === 'race' || choice.mode === 'time_trial') ? choice.laps : undefined }), 'primary big block'),
    back());
}

function unlockPrompt(trackId) {
  const t = TRACK_BY_ID[trackId];
  const l = openLayer(card(`Unlock ${t.name}?`,
    h('p', { text: `Costs ${fmtCredits(t.unlock.price || 0)}, or win the championship that unlocks it.` }),
    h('div', { class: 'row' },
      btn('Buy', async () => { try { await store.unlockTrack(trackId); choice.trackId = trackId; quick(); } catch { /* toast shown */ } l.close(); }, 'primary'),
      btn('Cancel', () => l.close(), 'ghost'))));
}

function career() {
  const champs = Object.values(store.getCareerEval()).sort((a, b) => a.order - b.order);
  const pr = store.getSelectedSetup().pr || 0;
  page('Career', ...champs.map((c) => card(`${c.name} (${c.completedCount}/${c.totalCount})`,
    ...c.events.map((e) => h('div', { class: 'row', style: { marginBottom: '6px' } },
      h('span', { class: 'lbl2', text: `${e.completed ? '✓ ' : ''}${e.name} · ${RACE_MODES[e.mode].name} · needs PR ${e.minPR}` }),
      !e.unlocked ? h('span', { class: 'chip', text: 'Locked' })
        : pr < e.minPR ? h('span', { class: 'chip orange', text: `Your PR ${pr}` })
          : btn('Start', () => startRace({ ...EVENT_BY_ID[e.id], eventId: e.id }), 'small primary'))))), back());
}

function garage(viewId) {
  const id = typeof viewId === 'string' ? viewId : store.getSelectedSetup().vehicleId;
  const s = store.getSetup(id);
  const act = (p) => p.then(() => { audio.playPurchase(); garage(id); }).catch(() => {});
  showroom.setCar(s);
  page('Garage',
    card(null, h('div', { class: 'row', style: { flexWrap: 'nowrap', overflowX: 'auto' } }, ...VEHICLES.map((v) => btn(v.name, () => garage(v.id), `small ${v.id === id ? 'primary' : ''}`)))),
    h('div', { style: { height: '30vh' } }),
    card(s.def.name, h('p', { text: s.def.tagline }),
      s.owned
        ? btn(store.state.selectedVehicleId === id ? 'Selected' : 'Select', () => act(store.selectVehicle(id)), 'primary')
        : btn(`Buy ${fmtCredits(s.def.price)}`, () => act(store.buyVehicle(id)), 'hot')),
    s.owned ? card(`Upgrades · PR ${s.pr}`, ...UPGRADE_COMPONENTS.map((u) => {
      const lvl = s.upgrades[u.id] || 0;
      return h('div', { class: 'row', style: { marginBottom: '6px' } },
        h('span', { class: 'lbl2', text: `${u.name} ${lvl}/${GAME.maxUpgradeLevel}` }),
        lvl >= GAME.maxUpgradeLevel ? h('span', { class: 'chip green', text: 'Max' })
          : btn(fmtCredits(store.upgradeCost(id, u.id, lvl)), () => act(store.upgradeVehicle(id, u.id)), 'small'));
    })) : null,
    s.owned ? card('Paint', h('div', { class: 'swatches' }, ...PAINT_COLORS.map((c) => h('button', {
      class: `swatch ${c === s.paint ? 'on' : ''}`, style: { background: c }, 'aria-label': c,
      onclick: () => act(store.customizeVehicle(id, { paint: c, finish: s.finish, rimColor: s.rimColor, caliperColor: s.caliperColor, stripes: s.stripes })),
    })))) : null,
    back());
  showroom.setActive(true);
}

function openSettings(onClose) {
  const s = store.settings;
  const set = (k) => (v) => {
    const val = k === 'quality' || k === 'camera' ? v : Number(v);
    store.updateSettings({ [k]: val });
    if (k === 'quality') pipeline.setQuality(val);
    if (k === 'camera') race?.cam.setMode(val);
    audio.setVolumes({ master: store.settings.masterVolume, music: store.settings.musicVolume, sfx: store.settings.sfxVolume });
  };
  const vols = [0, 0.25, 0.55, 0.85, 1].map((v) => [v, `${Math.round(v * 100)}%`]);
  const l = openLayer(card('Settings', h('div', { class: 'row' },
    select('Graphics', ['low', 'medium', 'high', 'ultra'].map((q) => [q, q]), s.quality, set('quality')),
    select('Camera', CAMERA_MODES.map((c) => [c.id, c.name]), s.camera, set('camera')),
    select('Master volume', vols, s.masterVolume, set('masterVolume')),
    select('Music', vols, s.musicVolume, set('musicVolume')),
    select('Effects', vols, s.sfxVolume, set('sfxVolume'))),
  btn('Done', () => l.close(), 'primary')), { onClose });
}

// ---------------------------------------------------------------- race
function startRace(cfg) {
  const setup = store.getSelectedSetup();
  const config = normalizeRaceConfig({ ...cfg, vehicleId: setup.vehicleId });
  const trackDef = TRACK_BY_ID[config.trackId];
  const geom = new TrackGeometry(trackDef);
  const weather = WEATHER[config.weather];
  const opts = buildSimulationOptions(config, {
    playerName: store.player.name, upgrades: setup.upgrades, color: setup.paint, finish: setup.finish,
    rimColor: setup.rimColor, caliperColor: setup.caliperColor, stripes: setup.stripes,
  });
  const sim = new RaceSimulation({ ...opts, geom, line: buildRacingLine(geom) });
  const scene = new THREE.Scene();
  const quality = store.settings.quality;
  const world = buildTrackWorld({ scene, geom, trackDef, weatherId: config.weather, quality, renderer: pipeline.renderer });
  if (config.mode === 'checkpoint') world.addCheckpointGates();
  const cars = new Map();
  for (const r of sim.racers) {
    const v = new VehicleVisual(VEHICLE_BY_ID[r.vehicleId], {
      paint: r.color, finish: r.finish, rimColor: r.rimColor, caliperColor: r.caliperColor, stripes: r.stripes,
    }, { lod: !r.isPlayer, shadows: r.isPlayer });
    v.setHeadlights(true);
    scene.add(v.group);
    cars.set(r.id, v);
  }
  const cam = new CameraController(innerWidth / innerHeight);
  cam.setMode(store.settings.camera);
  const fx = new ParticleFX(scene, cam.camera, quality);
  fx.setEnvironment(trackDef.env, config.weather);
  showroom.setActive(false);
  document.body.classList.add('racing');
  const debris = new Debris(scene);
  race = { cfg, config, geom, sim, scene, world, cars, cam, fx, debris, acc: 0, countdown: 3.6, shown: null, elapsed: 0, endTimer: 0, done: false, paused: false };
  race.clientRaceId = `race-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  hud.setup({
    trackDef, geom, mode: config.mode, laps: config.laps, difficulty: config.difficulty, modeDef: RACE_MODES[config.mode],
    eventLabel: config.eventId ? EVENT_BY_ID[config.eventId].name : null, weatherName: weather.name,
  });
  hud.show();
  input.setEnabled(true);
  audio.setEngine(opts.playerSpec);
  audio.startMusic('race');
  draw(0);
}

function leaveRace() {
  if (!race) return;
  pauseLayer?.close();
  pauseLayer = null;
  for (const v of race.cars.values()) v.dispose();
  race.fx.dispose();
  race.debris.dispose();
  race.world.dispose();
  race = null;
  input.setEnabled(false);
  hud.hide();
  document.body.classList.remove('racing');
  const off = { active: false, load: 0, rpm: 0, rpmNorm: 0, speedKph: 0 };
  audio.updateEngine(STEP, off); audio.updateTyres(STEP, off); audio.updateWind(STEP, off); audio.updateNitro(STEP, off);
  audio.startMusic('menu');
}

function pause() {
  if (!race || race.done) return;
  if (race.paused) { resume(); return; }
  race.paused = true;
  input.reset();
  const off = { active: false, load: 0, rpm: 0, rpmNorm: 0, speedKph: 0 };
  audio.updateEngine(STEP, off); audio.updateTyres(STEP, off); audio.updateWind(STEP, off); audio.updateNitro(STEP, off);
  const cfg = race.cfg;
  pauseLayer = openLayer(card('Paused', h('div', { class: 'row' },
    btn('Resume', resume, 'primary'),
    btn('Restart', () => { leaveRace(); startRace(cfg); }),
    btn('Settings', () => openSettings()),
    btn('Quit', () => { leaveRace(); menu(); }, 'danger'))), { dismissable: false });
}
function resume() {
  pauseLayer?.close();
  pauseLayer = null;
  if (race) race.paused = false;
}

function handleEvents() {
  const { sim, cars, fx, cam } = race;
  const me = sim.player.car;
  const pos = () => ({ x: me.x, y: race.geom.py[sim.player.locIndex] + 0.4, z: me.z });
  for (const e of sim.drainEvents()) {
    const mine = e.isPlayer || e.racerId === 'player';
    if (e.type === 'wallHit' && mine) { cam.addShake(0.6); audio.playCollision(0.6); fx.spawnSparks(pos(), 14); race.debris.burst(pos(), me.vx, me.vz); cars.get('player').onWallHit(0.5, sim.player.lateral > 0 ? 1 : -1, 0); }
    else if (e.type === 'carHit') { if (Math.hypot(me.vx, me.vz) > 3) audio.playCollision(0.25); }
    else if (e.type === 'lap' && mine) { audio.playLap(); if (e.lapMs) hud.banner(`LAP ${fmtLap(e.lapMs)}`); }
    else if (e.type === 'checkpoint' && mine) { audio.playCheckpoint(); hud.banner('CHECKPOINT'); }
    else if (e.type === 'eliminated') { hud.banner(mine ? 'ELIMINATED' : `${e.racerName} OUT`, '', 'red'); audio.playEliminated(); }
    else if (e.type === 'timeout') hud.banner('TIME UP', '', 'red');
    else if (e.type === 'finish' && mine) { hud.banner('FINISH', '', 'gold'); audio.playWin(); }
  }
  for (const e of sim.drainCarEvents(sim.player)) if (e.type === 'shift') audio.playShift();
  for (const r of sim.racers) if (!r.isPlayer) r.car.events.length = 0;
}

function update(dt) {
  const { sim } = race;
  if (race.countdown > 0) {
    race.countdown -= dt;
    const n = race.countdown > 0.6 ? Math.ceil(race.countdown - 0.6) : 0;
    if (n !== race.shown) {
      race.shown = n;
      hud.countdown(n ? String(n) : 'GO', '', !n);
      audio.playCountdown(!n);
    }
    if (race.countdown <= 0.6 && !sim.started) sim.start();
    if (!sim.started) { input.update(dt); return; }
  } else if (race.shown !== null) { hud.countdown('', '', false, true); clear(hud.elCountdown); race.shown = null; }
  race.acc += dt;
  while (race.acc >= STEP) {
    const c = input.update(STEP);
    // The physics "right" is screen-left for the chase camera, so flip steering for the human.
    sim.setPlayerInput({ ...c, steer: -c.steer });
    sim.step(STEP);
    race.acc -= STEP;
  }
  handleEvents();
  if (sim.playerDone && !race.done) {
    race.done = true;
    input.setEnabled(false);
    race.endTimer = 2;
  }
  if (race.done && race.endTimer > 0) {
    race.endTimer -= dt;
    if (race.endTimer <= 0) finish();
  }
}

async function finish() {
  const current = race;
  const { sim, config, clientRaceId, cfg } = current;
  sim.resolveAfterPlayer(120);
  const res = sim.buildResults();
  let saved = null;
  try {
    saved = await store.finishRace({ ...res, clientRaceId, eventId: config.eventId });
  } catch (err) { toast(`Result not saved: ${err.message}`, 'error', 6000); }
  if (race !== current) return;
  leaveRace();
  const rw = saved?.rewards;
  page(res.status === 'finished' ? `Finished P${res.position}/${res.totalRacers}` : res.status === 'timeout' ? 'Time up' : 'Eliminated',
    card(null, h('div', { text: `Total ${fmtTime(res.totalTimeMs)} · Best lap ${res.bestLapMs != null ? fmtLap(res.bestLapMs) : '--'} · Top ${res.topSpeedKph} km/h` }),
      rw ? h('div', { class: 'gold', text: `+${fmtCredits(rw.raceCredits ?? rw.credits ?? 0)} · +${rw.xp ?? 0} XP` }) : null),
    card('Classification', ...res.racers.map((r) => h('div', { class: r.isPlayer ? 'cyan' : '', text: `${r.position}. ${r.isPlayer ? 'You' : r.name}  ${r.status === 'finished' && r.totalTimeMs ? fmtTime(r.totalTimeMs) : r.status}` }))),
    btn('Race again', () => startRace(cfg), 'primary big block'),
    btn('Main menu', menu, 'big block'));
}

function draw(dt) {
  const { sim, geom, cars, cam, fx, world, config } = race;
  race.elapsed += dt;
  for (const r of sim.racers) {
    const v = cars.get(r.id);
    v.group.visible = !r.eliminated;
    const c = r.car;
    v.update(dt, {
      x: c.x, y: geom.py[r.locIndex] + 0.02, z: c.z, yaw: c.yaw, speed: c.vLong, steer: c.steer,
      steerAngle: c.steerAngle, roll: 0, pitch: 0, wheelSlip: c.wheelSpin, braking: c.brake > 0.1,
    });
    if (!r.eliminated && c.drifting && Math.random() < 0.4) fx.spawnSmoke({ x: c.x, y: geom.py[r.locIndex] + 0.2, z: c.z }, { count: 1 });
  }
  const p = sim.player;
  const c = p.car;
  const y = geom.py[p.locIndex];
  const t = c.telemetry;
  cam.update(dt || STEP, { x: c.x, y, z: c.z, yaw: c.yaw, speed: c.vLong, speedKph: t.speedKph, steer: c.steer, boosting: c.boosting, drifting: c.drifting });
  if (c.boosting) fx.spawnFire({ x: c.x - Math.sin(c.yaw) * 2.3, y: y + 0.4, z: c.z - Math.cos(c.yaw) * 2.3 }, { boost: true });
  world.update(dt, race.elapsed, cam.camera, { x: c.x, y, z: c.z });
  race.debris.update(dt);
  fx.update(dt, race.elapsed, { speedKph: t.speedKph, boosting: c.boosting });

  const order = sim.ranking();
  const info = sim.playerStandings();
  hud.update({
    telemetry: t, mode: config.mode, timeMs: info.raceTimeMs, lap: info.lap, totalLaps: config.laps, lapTimeMs: info.lapTimeMs,
    bestLapMs: p.bestLapMs, position: info.position, total: info.total, elimIn: info.nextEliminationIn,
    cpCount: sim.cpCount, checkpointPassed: p.checkpointPassed, cpTimer: sim.checkpointTimer, finalLap: config.laps > 0 && p.laps >= config.laps - 1,
    lapsLeft: Math.max(0, config.laps - p.laps), wrongWay: sim.wrongWay, speedKphTop: p.topSpeedKph,
    mapCars: sim.racers.map((r) => ({ x: r.car.x, z: r.car.z, yaw: r.car.yaw, color: r.color, isPlayer: r.isPlayer, eliminated: r.eliminated, finished: r.finished })),
  });
  hud.setStandings(order.map((r, i) => ({ name: r.name, isPlayer: r.isPlayer, position: i + 1, out: r.eliminated, gap: '' })));

  const sound = { active: !race.paused && !race.done, load: c.throttle, rpm: c.rpm, rpmNorm: c.rpmNorm, boosting: c.boosting, speedKph: t.speedKph, slip: c.slipRear, drifting: c.drifting, time: race.elapsed };
  audio.updateEngine(dt, sound); audio.updateTyres(dt, sound); audio.updateWind(dt, sound); audio.updateNitro(dt, sound);
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  audio.update(dt);
  if (race) {
    if (!race.paused) { update(dt); if (race) draw(dt); }
    if (race) { pipeline.speedKph = race.sim.player.car.speedKph; pipeline.render(race.scene, race.cam.camera); pipeline.tick(dt, { adaptive: store.settings.adaptiveQuality !== false }); }
  } else {
    showroom.update(dt);
    showroom.render();
  }
}

async function boot() {
  clear(ui);
  ui.append(h('div', { class: 'pg' }, card('Loading…')));
  try {
    await store.init();
    if (isTouch) {
      document.body.classList.add('touch-mode');
      if (store.settings.quality === 'high') store.updateSettings({ quality: 'medium' });
    }
    pipeline = new RenderPipeline(document.getElementById('gl'), store.settings.quality);
    showroom = new Showroom(pipeline);
    showroom.resize(innerWidth, innerHeight);
    showroom.setCar(store.getSelectedSetup());
    showroom.setActive(true);
    showroom.attachControls(document.getElementById('gl'));
    hud = new Hud({ input, onPause: pause, onCamera: cycleCamera });
  } catch (err) {
    console.error(err);
    clear(ui);
    ui.append(h('div', { class: 'pg' }, card('Could not start the game', h('p', { text: err.message }), btn('Retry', () => location.reload(), 'primary'))));
    return;
  }
  function cycleCamera() { if (race) store.updateSettings({ camera: race.cam.cycleMode() }); }
  input.attach();
  input.on('pause', pause);
  input.on('camera', cycleCamera);
  input.on('mute', () => audio.toggleMute());
  store.on('error', (m) => toast(m, 'error'));
  const unlock = () => audio.unlock().then(() => {
    audio.setVolumes({ master: store.settings.masterVolume, music: store.settings.musicVolume, sfx: store.settings.sfxVolume });
    audio.startMusic(race ? 'race' : 'menu');
  });
  addEventListener('pointerdown', unlock, { once: true });
  addEventListener('keydown', unlock, { once: true });
  addEventListener('resize', () => {
    pipeline.setSize(innerWidth, innerHeight);
    showroom.resize(innerWidth, innerHeight);
    race?.cam.setAspect(innerWidth / innerHeight);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && race && !race.paused) pause(); });
  window.__game = { get race() { return race; }, store, startRace };
  menu();
  requestAnimationFrame(loop);
}
boot();
