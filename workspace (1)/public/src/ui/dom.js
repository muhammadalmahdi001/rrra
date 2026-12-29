// APEX VELOCITY — Lightweight DOM helpers, inline SVG icon set and UI utilities.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'id') el.id = v;
    else if (k === 'style') {
      if (typeof v === 'string') el.style.cssText = v;
      else Object.assign(el.style, v);
    } else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly') { if (v) el[k] = true; }
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) appendChildren(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

export function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; }
export function qs(sel, root = document) { return root.querySelector(sel); }
export function qsa(sel, root = document) { return [...root.querySelectorAll(sel)]; }

const ICONS = {
  flag: '<path d="M6 21V4"/><path d="M6 5h11l-2.2 4L17 13H6"/>',
  stopwatch: '<circle cx="12" cy="13" r="7"/><path d="M12 13V9.5"/><path d="M9.5 3h5"/><path d="M12 3v3"/><path d="M19 6l1.5-1.5"/>',
  skull: '<path d="M12 3c-4.4 0-7 3-7 6.8 0 2.2 1 3.8 2.5 4.8V18h9v-3.4c1.5-1 2.5-2.6 2.5-4.8C19 6 16.4 3 12 3z"/><circle cx="9" cy="10.5" r="1.3"/><circle cx="15" cy="10.5" r="1.3"/><path d="M10 18v3M14 18v3"/>',
  knockout: '<circle cx="12" cy="12" r="8"/><path d="M9 9l6 6M15 9l-6 6"/>',
  checkpoint: '<path d="M5 21V4"/><path d="M5 6h10l-1.6 3L15 12H5"/><circle cx="19" cy="17" r="3"/><path d="M19 15.6v1.6l1.1.8"/>',
  road: '<path d="M8 21L10 3M16 21L14 3"/><path d="M12 5v3M12 11v3M12 17v3"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v4M8.5 21h7M10 18h4"/>',
  podium: '<path d="M4 20V13h5v7M9.5 20V8h5v12M15 20V11h5v9"/><path d="M3 20h18"/>',
  speed: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4.5-6"/><circle cx="12" cy="17" r="1.3"/>',
  drift: '<path d="M4 19c4 0 3-7 8-7s5 4 8 2"/><path d="M17 11.6l3 2.4-3 2.4"/>',
  nitro: '<path d="M12 3c1 2.8 4.5 4.6 4.5 9a4.5 4.5 0 0 1-9 0c0-1.5.6-2.6 1.3-3.6.3 1.2 1 2 1.7 2.4C10.2 8.4 11 5.6 12 3z"/>',
  car: '<path d="M4 16v-3l2-4.5A2 2 0 0 1 7.8 7h8.4a2 2 0 0 1 1.8 1.5L20 13v3"/><path d="M3 16h18v2.5h-3V17H6v1.5H3z"/><circle cx="7.5" cy="17.2" r="1.4"/><circle cx="16.5" cy="17.2" r="1.4"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 0 0 5.2-5.2l-2.5 2.5-2.3-2.3 2.5-2.5z"/>',
  crown: '<path d="M4 18h16l1-10-5 4-4-6-4 6-5-4z"/><path d="M4 20.5h16"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 2.6 3 14 0 17M12 3.5c-3 2.6-3 14 0 17"/>',
  coins: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
  play: '<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor" stroke="none"/>',
  back: '<path d="M14.5 5l-7 7 7 7"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  camera: '<rect x="3" y="7" width="14" height="10" rx="2"/><path d="M17 10.5l4-2.5v8l-4-2.5z"/>',
  volume: '<path d="M4 9.5h3l4-3.5v12l-4-3.5H4z"/><path d="M15 9a4.5 4.5 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3l4-3.5v12l-4-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  exit: '<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4M18 12H9"/>',
  restart: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4 4v4.5h4.5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.6v.8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6"/>',
  cloud: '<path d="M6.5 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.4 1.6A3.8 3.8 0 0 1 17 18z"/>',
  rain: '<path d="M6.5 15a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.4 1.6A3.8 3.8 0 0 1 17 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  storm: '<path d="M6.5 14a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.4 1.6A3.8 3.8 0 0 1 17 14z"/><path d="M12.5 15l-2.5 3.5h3L11 22"/>',
  snow: '<path d="M6.5 14a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.4 1.6A3.8 3.8 0 0 1 17 14z"/><path d="M8 18v.2M12 19.5v.2M16 18v.2M10 21.5v.2M14 21.5v.2"/>',
  engine: '<rect x="4" y="9" width="13" height="8" rx="1.5"/><path d="M7 9V6h5v3M17 11h3v4h-3M9 13h4"/>',
  turbo: '<circle cx="12" cy="12" r="4"/><path d="M12 8c0-3 3-4 5-3M16 12c3 0 4 3 3 5M12 16c0 3-3 4-5 3M8 12c-3 0-4-3-3-5"/>',
  gearbox: '<path d="M6 5v14M12 5v8M18 5v14M6 12h12"/>',
  tire: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/><path d="M12 4v2.5M12 17.5V20M4 12h2.5M17.5 12H20"/>',
  brake: '<circle cx="12" cy="12" r="8"/><path d="M12 12l4-4"/><path d="M6.5 9h2M6.5 12h2M6.5 15h2"/>',
  chassis: '<path d="M4 15l2-5h12l2 5M4 15h16v3H4z"/><path d="M8 10V7h8v3"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-1.6-1.2-2.2-1.2-3.2 0-.8.7-1.5 1.7-1.5H17a4 4 0 0 0 4-4c0-4-4-7.5-9-7.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="6.8" r="1"/>',
  database: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  ticket: '<path d="M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3z"/><path d="M14 7v10"/>',
  chart: '<path d="M4 20V5M4 20h16M8 16v-5M12 16V8M16 16v-3M20 16V6"/>',
  bolt: '<path d="M13 2.5L5 13.5h5.5L9.5 21.5 19 10h-5.5z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1-4 4-6 7.5-6s6.5 2 7.5 6"/>',
  arrowRight: '<path d="M9.5 5l7 7-7 7"/>',
  arrowLeft: '<path d="M14.5 5l-7 7 7 7"/>',
  chevronDown: '<path d="M5 9l7 7 7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3M14 9l2 2"/>',
  gamepad: '<path d="M7 8h10a4 4 0 0 1 4 4l-.8 4.5A2.5 2.5 0 0 1 15.6 18L14 15.5h-4L8.4 18A2.5 2.5 0 0 1 3.8 16.5L3 12a4 4 0 0 1 4-4z"/><path d="M8 11v3M6.5 12.5h3M15 11.5h.1M17 13.5h.1"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="5.5"/><path d="M12 7v4"/>',
  trophy2: '<path d="M6 4h12v5c0 4-2.6 7-6 7s-6-3-6-7V4z"/><path d="M12 16v3M8 21h8"/>',
  location: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17l9 5 9-5"/>',
};

export function iconSvg(name, size = 20) {
  const body = ICONS[name] || ICONS.info;
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function icon(name, size = 20) {
  const span = document.createElement('span');
  span.className = 'ico-wrap';
  span.innerHTML = iconSvg(name, size);
  return span;
}

export function fmtTime(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.---';
  const t = Math.max(0, Math.round(ms));
  const m = Math.floor(t / 60000), s = Math.floor((t % 60000) / 1000), r = t % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}
export function fmtLap(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.---';
  const t = Math.max(0, Math.round(ms));
  const m = Math.floor(t / 60000), s = Math.floor((t % 60000) / 1000), r = t % 1000;
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}` : `${s}.${String(r).padStart(3, '0')}`;
}
export function fmtShortTime(ms) {
  if (ms == null) return '--';
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(2)}s`;
  return fmtLap(ms);
}
export function fmtNum(n) { return Number(n || 0).toLocaleString('en-US'); }
export function fmtCredits(n) { return `⬡ ${fmtNum(n)}`; }
export function fmtKmh(v) { return `${Math.round(v || 0)}`; }

// ---------------------------------------------------------------------------
// Toasts & modals
// ---------------------------------------------------------------------------
let toastRoot = null;
export function toast(message, type = 'info', duration = 3200) {
  if (!toastRoot) toastRoot = document.getElementById('toasts');
  if (!toastRoot) return;
  const icons = { info: 'info', success: 'check', error: 'close', reward: 'coins', achievement: 'trophy', warn: 'info' };
  const el = h('div', { class: `toast toast-${type}` },
    h('span', { class: 'toast-ico', html: iconSvg(icons[type] || 'info', 18) }),
    h('span', { class: 'toast-msg', text: message }),
  );
  toastRoot.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 350); }, duration);
}

export function openLayer(content, { className = '', dismissable = true, onClose = null } = {}) {
  const root = document.getElementById('overlays');
  const wrapper = h('div', { class: `layer ${className}` });
  const backdrop = h('div', { class: 'layer-backdrop' });
  const panel = h('div', { class: 'layer-panel' }, content);
  wrapper.append(backdrop, panel);
  const close = () => {
    wrapper.classList.remove('show');
    setTimeout(() => { wrapper.remove(); onClose?.(); }, 220);
    if (dismissable) document.removeEventListener('keydown', escHandler);
  };
  const escHandler = (e) => { if (e.key === 'Escape' && dismissable) { e.stopPropagation(); close(); } };
  if (dismissable) {
    backdrop.addEventListener('click', close);
    // capture so game input does not also react
    document.addEventListener('keydown', escHandler, true);
  }
  root.appendChild(wrapper);
  requestAnimationFrame(() => wrapper.classList.add('show'));
  return { wrapper, panel, close, setDismissable: (v) => { if (!v) document.removeEventListener('keydown', escHandler, true); } };
}

export function drawTrackMap(canvas, trackDef, { lineColor = '#00e5ff', bg = 'transparent', thickness = 2.2, startDot = true, grid = true } = {}) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const pts = trackDef.points;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]); }
  const spanX = maxX - minX || 1, spanZ = maxZ - minZ || 1;
  const pad = Math.min(W, H) * 0.12;
  const sc = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
  const ox = (W - spanX * sc) / 2, oz = (H - spanZ * sc) / 2;
  const px = (x) => ox + (x - minX) * sc;
  const pz = (z) => H - (oz + (z - minZ) * sc);
  if (grid) {
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px(pts[0][0]), pz(pts[0][2]));
  for (let i = 1; i < pts.length; i++) ctx.lineTo(px(pts[i][0]), pz(pts[i][2]));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = thickness + 4; ctx.stroke();
  ctx.strokeStyle = lineColor; ctx.lineWidth = thickness; ctx.stroke();
  if (startDot) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(px(pts[0][0]), pz(pts[0][2]), thickness + 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0b1018'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  return { px, pz, sc, minX, minZ, W, H };
}

export function statBar(label, value, { max = 100, color = '#00e5ff', suffix = '', showValue = true } = {}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return h('div', { class: 'statbar' },
    h('div', { class: 'statbar-head' }, h('span', { text: label }), showValue ? h('span', { class: 'statbar-val', text: `${Math.round(value)}${suffix}` }) : null),
    h('div', { class: 'statbar-track' }, h('div', { class: 'statbar-fill', style: { width: `${pct}%`, background: `linear-gradient(90deg, ${color}, ${color}cc)` } })),
  );
}

export function drawMiniTrackMap(canvas, trackDef, color) {
  return drawTrackMap(canvas, trackDef, { lineColor: color || '#00e5ff', thickness: 2.4, grid: false });
}

export function stars(n, total = 3) {
  const wrap = h('span', { class: 'stars' });
  for (let i = 0; i < total; i++) {
    const s = h('span', { class: `star ${i < n ? 'on' : ''}`, html: iconSvg('star', 14) });
    wrap.appendChild(s);
  }
  return wrap;
}
