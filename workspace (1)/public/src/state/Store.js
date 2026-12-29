// APEX VELOCITY — Client game state store (backed by the SQLite REST API).
import {
  api, DEFAULT_SETTINGS, QUALITY_PRESETS, readLocalPrefs, writeLocalPrefs,
} from '../config.js';
import {
  VEHICLE_BY_ID, TRACK_BY_ID, GAME, CHAMPIONSHIPS, ACHIEVEMENTS, RACE_MODES,
} from '../../../shared/catalog.js';
import { evaluateCareer, getUpgradeCost } from '../../../shared/logic.js';

export class GameStore {
  constructor() {
    this.state = null;
    this.playerId = 1;
    this.listeners = new Map();
    this._settingsTimer = null;
    this._pendingSettings = null;
    this.ready = false;
    this.preferences = readLocalPrefs();
    this.connectionOk = true;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) { try { fn(payload); } catch (err) { console.error('[store listener]', err); } }
  }

  async init() {
    try {
      const res = await api.bootstrap();
      this.playerId = res.state?.player?.id || this.playerId;
      this.connectionOk = true;
      this._apply(res.state);
      this.ready = true;
      return this.state;
    } catch (err) {
      this.connectionOk = false;
      this.emit('error', err.message || 'Could not reach the game server');
      throw err;
    }
  }

  _apply(state) {
    if (!state) return;
    this.state = state;
    // merge server settings with local defaults for any missing keys
    this.state.settings = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };
    this.emit('state', this.state);
  }

  get player() { return this.state?.player; }
  get settings() { return this.state?.settings || { ...DEFAULT_SETTINGS, ...this.preferences.settings }; }
  get quality() { return QUALITY_PRESETS[this.settings.quality] || QUALITY_PRESETS.high; }
  get credits() { return this.state?.player?.credits ?? 0; }

  getSetup(vehicleId) {
    const rec = this.state?.vehicles.find((v) => v.vehicleId === vehicleId);
    const def = VEHICLE_BY_ID[vehicleId];
    if (!def) return null;
    if (!rec) {
      return {
        vehicleId, def, owned: false, upgrades: { engine: 0, turbo: 0, gearbox: 0, tires: 0, brakes: 0, chassis: 0 },
        paint: def.paint, finish: 'metallic', rimColor: '#c0c7d0', caliperColor: '#ff3b30', stripes: false,
      };
    }
    return {
      vehicleId, def, owned: true, upgrades: rec.upgrades,
      paint: rec.paint, finish: rec.finish, rimColor: rec.rimColor, caliperColor: rec.caliperColor,
      stripes: !!rec.stripes, pr: rec.pr,
    };
  }

  getSelectedSetup() {
    const id = this.state?.selectedVehicleId || GAME.starterVehicle;
    return this.getSetup(id);
  }

  isTrackUnlocked(trackId) {
    return !!this.state?.unlockedTracks?.includes(trackId);
  }

  getCareerEval() {
    const done = {};
    for (const [cid, rec] of Object.entries(this.state?.championships || {})) done[cid] = !!rec?.completed;
    return evaluateCareer(this.state?.career || {}, done);
  }

  getAchievementStates() {
    return this.state?.achievements || [];
  }

  getTrackBest(trackId, modeGroup) {
    const pbs = this.state?.personalBests || [];
    return pbs.find((p) => p.trackId === trackId && p.modeGroup === modeGroup) || null;
  }

  // -------------------------------------------------------------------------
  // Mutations (all persist immediately through the server/SQLite)
  // -------------------------------------------------------------------------
  async _mutate(fn, { silent = false } = {}) {
    try {
      const res = await fn();
      if (res && res.state) this._apply(res.state);
      return res;
    } catch (err) {
      if (!silent) this.emit('error', err.message || 'Action failed');
      throw err;
    }
  }

  buyVehicle(vehicleId) { return this._mutate(() => api.buy(vehicleId)); }
  upgradeVehicle(vehicleId, component) { return this._mutate(() => api.upgrade(vehicleId, component)); }
  selectVehicle(vehicleId) { return this._mutate(() => api.select(vehicleId)); }
  unlockTrack(trackId) { return this._mutate(() => api.unlockTrack(trackId)); }
  customizeVehicle(vehicleId, customization) { return this._mutate(() => api.customize(vehicleId, customization)); }
  renamePlayer(name) { return this._mutate(() => api.rename(name)); }

  async finishRace(payload) {
    const res = await api.finishRace(payload);
    if (res.state) this._apply(res.state);
    return res;
  }

  /** Optimistic settings update, persisted (debounced) to SQLite. */
  updateSettings(patch) {
    const next = { ...this.settings, ...patch };
    this.state.settings = next;
    writeLocalPrefs({ settings: next });
    this.emit('state', this.state);
    this.emit('settings', next);
    this._pendingSettings = { ...(this._pendingSettings || {}), ...patch };
    clearTimeout(this._settingsTimer);
    this._settingsTimer = setTimeout(() => this._flushSettings(), 350);
    return next;
  }

  async _flushSettings() {
    const patch = this._pendingSettings;
    this._pendingSettings = null;
    if (!patch) return;
    try {
      const full = this.settings;
      const res = await api.settings(full);
      if (res && res.state) {
        // don't clobber newer unsaved local changes
        if (!this._pendingSettings) this._apply(res.state);
        else this.state.player = res.state.player;
      }
    } catch (err) {
      this.emit('error', `Settings not saved: ${err.message}`);
    }
  }

  async flushNow() {
    clearTimeout(this._settingsTimer);
    await this._flushSettings();
  }

  upgradeCost(vehicleId, componentId, level) { return getUpgradeCost(vehicleId, componentId, level); }

  getChampionshipForEvent(eventId) {
    return CHAMPIONSHIPS.find((c) => (this.state?.career?.[eventId]?.championshipId) === c.id) || null;
  }
}

export { VEHICLE_BY_ID, TRACK_BY_ID, GAME, CHAMPIONSHIPS, ACHIEVEMENTS, RACE_MODES };
