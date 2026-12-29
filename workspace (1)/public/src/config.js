// APEX VELOCITY — Client configuration, quality presets and API helper.

export const QUALITY_PRESETS = {
  low: {
    id: 'low', name: 'Low', pixelRatio: 0.8, bloom: false, msaa: 0, shadows: false, shadowSize: 1024,
    envRes: 128, particleScale: 0.45, drawDistance: 700, terrainSeg: 42, foliage: 0.5, bloomStrength: 0.0,
    desc: 'Best performance — no bloom, reduced particles & foliage.',
  },
  medium: {
    id: 'medium', name: 'Medium', pixelRatio: 1.0, bloom: false, msaa: 0, shadows: true, shadowSize: 1024,
    envRes: 256, particleScale: 0.75, drawDistance: 1000, terrainSeg: 64, foliage: 0.75, bloomStrength: 0.0,
    desc: 'Balanced visuals — shadows on, direct rendering.',
  },
  high: {
    id: 'high', name: 'High', pixelRatio: 1.35, bloom: true, msaa: 4, shadows: true, shadowSize: 2048,
    envRes: 256, particleScale: 1.0, drawDistance: 1500, terrainSeg: 88, foliage: 1.0, bloomStrength: 0.52,
    desc: 'Recommended — HDR bloom, 4× MSAA, high-res shadows.',
  },
  ultra: {
    id: 'ultra', name: 'Ultra', pixelRatio: 2.0, bloom: true, msaa: 4, shadows: true, shadowSize: 4096,
    envRes: 512, particleScale: 1.4, drawDistance: 2000, terrainSeg: 110, foliage: 1.3, bloomStrength: 0.62,
    desc: 'Maximum fidelity — 4K shadows, ultra bloom, dense effects.',
  },
};

export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];

export const CAMERA_MODES = [
  { id: 'chase', name: 'Chase' },
  { id: 'close', name: 'Close Chase' },
  { id: 'hood', name: 'Hood' },
  { id: 'bumper', name: 'Bumper' },
];

export const DEFAULT_SETTINGS = {
  quality: 'high', masterVolume: 0.85, musicVolume: 0.55, sfxVolume: 0.9, camera: 'chase',
  showFps: false, adaptiveQuality: true, assistSteer: 0.65, assistTraction: 0.6, assistAbs: 0.7,
};

export const PLAYER_ID_KEY = 'apex_velocity_player_id';
export const LOCAL_PREFS_KEY = 'apex_velocity_local_prefs';

export function getPlayerId() {
  try {
    let id = parseInt(localStorage.getItem(PLAYER_ID_KEY) || '1', 10);
    if (!Number.isFinite(id) || id < 1 || id > 8) id = 1;
    return id;
  } catch { return 1; }
}

export function readLocalPrefs() {
  try { return JSON.parse(localStorage.getItem(LOCAL_PREFS_KEY) || '{}') || {}; } catch { return {}; }
}
export function writeLocalPrefs(patch) {
  try { localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify({ ...readLocalPrefs(), ...patch })); } catch { /* private mode */ }
}

/** Tiny fetch wrapper for the game's REST API. Uses relative URLs so the preview proxy works. */
export async function apiRequest(path, { method = 'GET', body = null, playerId = getPlayerId(), signal } = {}) {
  const headers = { 'x-player-id': String(playerId) };
  if (body) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(path, {
      method, headers, signal,
      body: body ? JSON.stringify({ playerId, ...body }) : undefined,
    });
  } catch (err) {
    const e = new Error('Network error — is the APEX VELOCITY server running?');
    e.network = true; e.cause = err; throw e;
  }
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok || (data && data.ok === false)) {
    const e = new Error((data && data.error) || `Request failed (${res.status})`);
    e.status = res.status; e.data = data; throw e;
  }
  return data || {};
}

export const api = {
  health: () => apiRequest('/api/health'),
  bootstrap: () => apiRequest('/api/bootstrap'),
  save: () => apiRequest('/api/save'),
  finishRace: (payload) => apiRequest('/api/race/finish', { method: 'POST', body: payload }),
  buy: (vehicleId) => apiRequest('/api/garage/buy', { method: 'POST', body: { vehicleId } }),
  upgrade: (vehicleId, component) => apiRequest('/api/garage/upgrade', { method: 'POST', body: { vehicleId, component } }),
  customize: (vehicleId, customization) => apiRequest('/api/garage/customize', { method: 'POST', body: { vehicleId, customization } }),
  select: (vehicleId) => apiRequest('/api/garage/select', { method: 'POST', body: { vehicleId } }),
  unlockTrack: (trackId) => apiRequest('/api/tracks/unlock', { method: 'POST', body: { trackId } }),
  settings: (settings) => apiRequest('/api/settings', { method: 'POST', body: { settings } }),
  rename: (name) => apiRequest('/api/profile/rename', { method: 'POST', body: { name } }),
};

export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }
export function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
export function randRange(a, b) { return a + Math.random() * (b - a); }
export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
