// APEX VELOCITY — Procedural track & environment builder.
// Generates the spline road, curbs, barriers, terrain, tunnels, gantries and environment-specific
// scenery (cities, coast, mountains, desert, race circuit, neon metropolis), plus sky, lights and IBL.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getEnvConfig, buildSkyDome, createEnvMap } from './Environment.js';

// ---------------------------------------------------------------------------
// Deterministic noise helpers
// ---------------------------------------------------------------------------
function hash2(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) {
  let v = 0, a = 0.5;
  for (let i = 0; i < 4; i++) { v += a * vnoise(x, y); x = x * 2.03 + 17.1; y = y * 2.01 + 9.3; a *= 0.5; }
  return v;
}
function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------
function canvasTex(w, h, draw, { repeat = false, repeatX = 1, repeatY = 1, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeatX, repeatY); }
  t.anisotropy = 4;
  return t;
}

function makeRoadTexture(kind, seed = 1) {
  const R = rng(seed * 7919 + 13);
  return canvasTex(512, 1024, (ctx, w, h) => {
    // asphalt base
    ctx.fillStyle = kind === 'circuit' ? '#2b2d32' : '#2e3035';
    ctx.fillRect(0, 0, w, h);
    // coarse aggregate noise
    for (let i = 0; i < 16000; i++) {
      const x = R() * w, y = R() * h, s = 0.6 + R() * 1.8;
      const g = 34 + Math.floor(R() * 44);
      ctx.fillStyle = `rgba(${g},${g + 1},${g + 4},${0.25 + R() * 0.3})`;
      ctx.fillRect(x, y, s, s);
    }
    // patches / tar seams
    for (let i = 0; i < 12; i++) {
      ctx.strokeStyle = `rgba(18,19,22,${0.25 + R() * 0.25})`;
      ctx.lineWidth = 1 + R() * 2.5;
      ctx.beginPath();
      let x = R() * w, y = R() * h; ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += (R() - 0.5) * 120; y += R() * 90; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // subtle tire wear bands
    const band = ctx.createLinearGradient(0, 0, w, 0);
    band.addColorStop(0, 'rgba(0,0,0,0)'); band.addColorStop(0.25, 'rgba(10,10,12,0.22)');
    band.addColorStop(0.5, 'rgba(0,0,0,0)'); band.addColorStop(0.75, 'rgba(10,10,12,0.22)'); band.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = band; ctx.fillRect(0, 0, w, h);
    // markings
    if (kind === 'circuit') {
      ctx.fillStyle = '#eef0f2';
      ctx.fillRect(w * 0.035, 0, w * 0.016, h);
      ctx.fillRect(w * 0.949, 0, w * 0.016, h);
      // subtle center grid dashes
      ctx.fillStyle = 'rgba(230,232,236,0.25)';
      for (let y = 0; y < h; y += 128) ctx.fillRect(w * 0.5 - 2, y, 4, 56);
    } else {
      // edge lines
      ctx.fillStyle = '#e9ecef';
      ctx.fillRect(w * 0.028, 0, w * 0.016, h);
      ctx.fillRect(w * 0.956, 0, w * 0.016, h);
      // dashed lane dividers
      ctx.fillStyle = '#dfe3e8';
      for (const u of [0.25, 0.75]) {
        for (let y = 0; y < h; y += 256) ctx.fillRect(w * u - 3, y + 30, 6, 118);
      }
      // double yellow centre
      ctx.fillStyle = '#f2c230';
      ctx.fillRect(w * 0.492 - 5, 0, 5, h);
      ctx.fillRect(w * 0.508, 0, 5, h);
    }
    // worn marking noise
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(40,42,46,${R() * 0.35})`;
      ctx.fillRect(R() * w, R() * h, 2 + R() * 5, 1 + R() * 3);
    }
  }, { repeat: true, repeatX: 1, repeatY: 1 });
}

function makeWetRoughnessTexture() {
  const R = rng(991);
  return canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#8c8c8c'; ctx.fillRect(0, 0, w, h);
    // smooth/mid streaks along driving lanes
    for (let i = 0; i < 240; i++) {
      const x = R() * w, y = R() * h, ww = 4 + R() * 26, hh = 20 + R() * 90;
      const g = 50 + Math.floor(R() * 90);
      ctx.fillStyle = `rgba(${g},${g},${g},0.32)`;
      ctx.beginPath(); ctx.ellipse(x, y, ww, hh, 0, 0, Math.PI * 2); ctx.fill();
    }
    // dark puddles = very glossy
    for (let i = 0; i < 26; i++) {
      const x = R() * w, y = R() * h;
      const rx = 14 + R() * 42, ry = 24 + R() * 90;
      const grd = ctx.createRadialGradient(x, y, 2, x, y, Math.max(rx, ry));
      grd.addColorStop(0, 'rgba(18,18,18,0.95)'); grd.addColorStop(0.7, 'rgba(30,30,30,0.8)'); grd.addColorStop(1, 'rgba(120,120,120,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }, { repeat: true, repeatX: 1, repeatY: 1, srgb: false });
}

function makeBarrierTexture(style) {
  const R = rng(style.length * 131 + 7);
  return canvasTex(256, 128, (ctx, w, h) => {
    const palettes = {
      city: ['#9aa1a8', '#c9ced3', '#f2c230', '#6d747c'],
      tokyo: ['#232733', '#3a4152', '#00e5ff', '#151822'],
      circuit: ['#e8ebee', '#ffffff', '#1f6fd0', '#e63946'],
      coast: ['#e6e2d8', '#f5f2ea', '#2f7fd0', '#b9b4a6'],
      alpine: ['#7d848c', '#a4abb2', '#e8edf2', '#5d646b'],
      desert: ['#b88a63', '#d3a67d', '#f2c230', '#8a6444'],
    };
    const [base, light, stripe, dark] = palettes[style] || palettes.city;
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    // panel joints
    ctx.fillStyle = dark;
    for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 3, h);
    // top accent stripe (u=0 is bottom? we map u as height fraction)
    ctx.fillStyle = stripe; ctx.fillRect(0, 0, w, 16);
    ctx.fillStyle = light; ctx.fillRect(0, 16, w, 8);
    // grime / concrete noise
    for (let i = 0; i < 1600; i++) {
      const g = R() < 0.5 ? 0 : 255;
      ctx.fillStyle = `rgba(${g},${g},${g},${R() * 0.07})`;
      ctx.fillRect(R() * w, 24 + R() * (h - 24), 1 + R() * 5, 1 + R() * 8);
    }
    // bottom shadow
    const grd = ctx.createLinearGradient(0, h * 0.55, 0, h);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
  }, { repeat: true, repeatX: 1, repeatY: 1 });
}

function makeCurbTexture() {
  return canvasTex(64, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f2f3f5'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e03131'; ctx.fillRect(0, 0, w, h / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 2, h);
  }, { repeat: true, repeatX: 1, repeatY: 1 });
}

function makeCheckerTexture() {
  return canvasTex(256, 64, (ctx, w, h) => {
    const s = 16;
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#f4f6f8' : '#101216';
      ctx.fillRect(x * s, y * s, s, s);
    }
  });
}

function makeFacadeTexture(variant, night, seed = 1) {
  const R = rng(seed * 977 + variant * 31 + (night ? 5 : 0));
  const styles = [
    { wall: '#3b4654', glass: '#1a2a3d', frame: '#2a333e', warm: '#ffdca0' },
    { wall: '#6d6257', glass: '#20324a', frame: '#4d443b', warm: '#ffe3b0' },
    { wall: '#4c5866', glass: '#16283c', frame: '#333e4a', warm: '#ffd08a' },
    { wall: '#2c3340', glass: '#0f1d30', frame: '#1c2430', warm: '#a8e6ff' },
  ];
  const st = styles[variant % styles.length];
  return canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = night ? '#0b0e17' : st.wall;
    ctx.fillRect(0, 0, w, h);
    const cols = 7, rows = 16;
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      if (!night && r % 5 === 0) { ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(0, r * ch, w, 4); } // ledge
      // floor band
      if (!night) {
        ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(0, r * ch + ch - 4, w, 4);
      }
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 5, y = r * ch + 5, ww = cw - 10, hh = ch - 12;
        const lit = night && R() < (variant === 3 ? 0.52 : 0.34);
        if (night) {
          ctx.fillStyle = '#070b14'; ctx.fillRect(x, y, ww, hh);
          if (lit) {
            const col = R() < 0.75 ? st.warm : '#9fdcff';
            ctx.fillStyle = col;
            ctx.globalAlpha = 0.55 + R() * 0.45;
            ctx.fillRect(x + 1, y + 1, ww - 2, hh - 2);
            ctx.globalAlpha = 1;
            if (R() < 0.4) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y + hh * 0.45, ww, hh * 0.2); }
          }
        } else {
          const grd = ctx.createLinearGradient(x, y, x + ww, y + hh);
          grd.addColorStop(0, st.glass); grd.addColorStop(1, '#5d7d9c');
          ctx.fillStyle = grd; ctx.fillRect(x, y, ww, hh);
          ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(x, y, ww, 2);
          // Blinds, reflections and mullions so that no two windows match.
          if (R() < 0.4) { ctx.fillStyle = 'rgba(225,220,205,0.55)'; ctx.fillRect(x, y, ww, hh * (0.2 + R() * 0.6)); }
          else if (R() < 0.3) { ctx.fillStyle = 'rgba(5,10,18,0.45)'; ctx.fillRect(x, y, ww, hh); }
          ctx.fillStyle = st.frame; ctx.fillRect(x + ww / 2 - 1, y, 2, hh); ctx.fillRect(x - 1, y + hh, ww + 2, 3);
        }
      }
    }
    // vertical pilasters
    ctx.fillStyle = night ? 'rgba(20,24,38,0.9)' : 'rgba(0,0,0,0.22)';
    for (let c = 0; c <= cols; c++) ctx.fillRect(c * cw - 2, 0, 4, h);
    if (variant === 2) { // brick-ish
      for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(0,0,0,${R() * 0.08})`; ctx.fillRect(R() * w, R() * h, 8, 3); }
    }
  });
}

function makeBillboardTexture(text, sub, colorA, colorB, accent = '#ffffff') {
  return canvasTex(512, 192, (ctx, w, h) => {
    const grd = ctx.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, colorA); grd.addColorStop(1, colorB);
    ctx.fillStyle = '#080b12'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = grd; ctx.fillRect(6, 6, w - 12, h - 12);
    // diagonal slashes
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.moveTo(w * 0.7, 0); ctx.lineTo(w * 0.86, 0); ctx.lineTo(w * 0.64, h); ctx.lineTo(w * 0.48, h); ctx.fill();
    ctx.fillStyle = '#05070b'; ctx.fillRect(12, h - 44, w - 24, 34);
    ctx.fillStyle = accent;
    ctx.font = '900 68px Orbitron, Arial Black, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 24, h * 0.42, w - 60);
    ctx.font = '600 24px Rajdhani, Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sub, 28, h - 26, w - 56);
  });
}

function makeCrowdTexture() {
  const R = rng(55);
  return canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1a1d24'; ctx.fillRect(0, 0, w, h);
    const colors = ['#e63946', '#ffb703', '#00b4d8', '#f8f9fa', '#7bd389', '#ff70a6', '#ffd60a', '#3a86ff'];
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 26; col++) {
        const x = col * 10 + (row % 2) * 5 + R() * 2, y = row * 14 + 4 + R() * 2;
        ctx.fillStyle = `rgba(20,22,28,0.9)`; ctx.fillRect(x - 1, y + 7, 8, 8);
        ctx.fillStyle = colors[Math.floor(R() * colors.length)];
        ctx.beginPath(); ctx.arc(x + 3, y + 2, 3.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(x, y + 5, 7, 7);
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let row = 0; row < 9; row++) ctx.fillRect(0, row * 14 + 12, w, 2);
  }, { repeat: true, repeatX: 2, repeatY: 1 });
}

// ---------------------------------------------------------------------------
// Small geometry helpers
// ---------------------------------------------------------------------------
// A crown made of many small leaves around a dark core, in place of a smooth ball.
function leafClump(radius, x, y, z, hex, seed) {
  const R = rng(seed);
  const base = new THREE.Color(hex);
  const pos = [], nor = [], col = [], uv = [];
  for (let i = 0; i < 230; i++) {
    const dir = new THREE.Vector3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize();
    const at = dir.clone().multiplyScalar(radius * (0.72 + R() * 0.4));
    const u = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).cross(dir).normalize().multiplyScalar(radius * 0.17);
    const v = dir.clone().cross(u).multiplyScalar(0.7);
    const corners = [at.clone().add(u), at.clone().add(v).addScaledVector(dir, radius * 0.06), at.clone().sub(u)];
    const face = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0]));
    if (face.dot(dir) < 0) corners.reverse();
    const shade = 0.75 + 0.3 * (dir.y + 1) / 2 + R() * 0.2;
    for (const p of corners) {
      pos.push(p.x + x, p.y + y, p.z + z);
      nor.push(dir.x, dir.y, dir.z);
      col.push(base.r * shade, base.g * shade, base.b * shade);
      uv.push(0, 0);
    }
  }
  const leaves = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) {
    leaves.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  }
  const core = new THREE.IcosahedronGeometry(radius * 0.66, 1);
  core.translate(x, y, z);
  colorize(core, `#${base.clone().multiplyScalar(0.65).getHexString()}`);
  return [core, leaves];
}

function colorize(geo, hex) {
  const c = new THREE.Color(hex);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function makeRibbon(geom, { latL, latR, yL = 0, yR = 0, vScale = 20, uL = 0, uR = 1, i0 = 0, i1 = geom.count, wrap = true, vStart = 0 }) {
  // Builds a ribbon strip along the track. latL/latR are lateral offsets (+ right).
  const N = geom.count;
  const positions = [], uvs = [], indices = [];
  const total = i1 - i0 + 1;
  for (let k = 0; k < total; k++) {
    let i = i0 + k;
    if (wrap) i = ((i % N) + N) % N; else i = Math.min(i, N - 1);
    const cxp = geom.px[i], cyp = geom.py[i], czp = geom.pz[i], rx = geom.rx[i], rz = geom.rz[i];
    const s = (k * geom.spacing) + (vStart || 0);
    positions.push(cxp + rx * latL, cyp + yL, czp + rz * latL);
    positions.push(cxp + rx * latR, cyp + yR, czp + rz * latR);
    uvs.push(uL, s / vScale, uR, s / vScale);
  }
  for (let k = 0; k < total - 1; k++) {
    const a = k * 2, b = a + 1, c = a + 2, d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addInstanced(parent, geo, mat, list, { castShadow = false, receiveShadow = false, name = 'instances' } = {}) {
  if (!list.length) return null;
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  mesh.name = name;
  mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler();
  list.forEach((it, i) => {
    p.set(it.x, it.y, it.z);
    e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ');
    q.setFromEuler(e);
    sc.set(it.sx || 1, it.sy || 1, it.sz || 1);
    m.compose(p, q, sc);
    mesh.setMatrixAt(i, m);
    if (it.color) mesh.setColorAt(i, it.color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

// ===========================================================================
// MAIN WORLD BUILDER
// ===========================================================================
export function buildTrackWorld({ scene, geom, trackDef, weatherId = 'clear', quality = 'high', renderer }) {
  const env = trackDef.env;
  const cfg = getEnvConfig(env, weatherId);
  const group = new THREE.Group();
  group.name = 'trackWorld';
  scene.add(group);
  const N = geom.count, L = geom.length, half = geom.width / 2, sp = geom.spacing;
  const rnd = rng(trackDef.id.length * 1009 + trackDef.points.length * 97 + 5);
  const detail = quality === 'low' ? 0.5 : quality === 'medium' ? 0.75 : 1.0;
  const terrainSeg = quality === 'low' ? 42 : quality === 'medium' ? 64 : 88;
  const disposables = [];

  // -------------------------------------------------------------------------
  // Sky, sun, hemisphere, IBL
  // -------------------------------------------------------------------------
  const sky = buildSkyDome(cfg);
  scene.add(sky);
  const hemi = new THREE.HemisphereLight(new THREE.Color(cfg.hemiSky), new THREE.Color(cfg.hemiGround), cfg.hemiIntensity);
  scene.add(hemi);
  const sunDir = new THREE.Vector3(...cfg.sunDir).normalize();
  const sun = new THREE.DirectionalLight(new THREE.Color(cfg.sunColor), cfg.sunIntensity);
  sun.castShadow = quality !== 'low';
  const shadowSize = quality === 'ultra' ? 4096 : quality === 'high' ? 2048 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const sc = 68;
  sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc; sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 420;
  sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);
  const envMap = createEnvMap(renderer, cfg);
  scene.environment = envMap;
  scene.environmentIntensity = cfg.envIntensity;
  scene.fog = new THREE.FogExp2(new THREE.Color(cfg.fogColor), cfg.fogDensity);
  renderer.toneMappingExposure = cfg.exposure;
  disposables.push(envMap, sky.geometry, sky.material);

  // -------------------------------------------------------------------------
  // Terrain height field
  // -------------------------------------------------------------------------
  const trackSamples = [];
  for (let i = 0; i < N; i += 3) trackSamples.push(i);
  const nearestTrack = (x, z) => {
    let best = 0, bestD = Infinity;
    for (let k = 0; k < trackSamples.length; k++) {
      const i = trackSamples[k];
      const dx = x - geom.px[i], dz = z - geom.pz[i];
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    // refine nearby
    for (let o = -3; o <= 3; o++) {
      const i = (best + o + N) % N;
      const dx = x - geom.px[i], dz = z - geom.pz[i];
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return { i: best, dist: Math.sqrt(bestD), roadY: geom.py[best] };
  };
  const baseHeight = (x, z) => {
    if (env === 'coast') return -6.5 + Math.max(0, fbm(x * 0.0042 + 3.1, z * 0.0042 - 1.7) - 0.58) * 75;
    if (env === 'alpine') return 6 + fbm(x * 0.0034 + 1.2, z * 0.0034 + 4.5) * 58 + (fbm(x * 0.013, z * 0.013) - 0.5) * 10;
    if (env === 'desert') return -2.2 + (fbm(x * 0.004 + 9.2, z * 0.004 - 2.2) - 0.45) * 9;
    return -0.45 + (fbm(x * 0.006, z * 0.006) - 0.5) * 1.6;
  };
  const nearR = env === 'city' || env === 'tokyo' ? 18 : env === 'alpine' ? 16 : 21;
  const blendR = env === 'coast' ? 85 : env === 'alpine' ? 62 : env === 'tokyo' ? 45 : 58;
  const terrainHeight = (x, z) => {
    const nt = nearestTrack(x, z);
    const near = nt.roadY - 0.42 + (fbm(x * 0.05, z * 0.05) - 0.5) * 0.25;
    if (nt.dist <= nearR) return near;
    const t = smooth(nearR, blendR, nt.dist);
    return near * (1 - t) + baseHeight(x, z) * t;
  };
  const bounds = geom.bounds;
  const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
  const terrainSize = Math.max(1500, span * 2.1 + 500);

  // -------------------------------------------------------------------------
  // Terrain mesh
  // -------------------------------------------------------------------------
  {
    const geo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSeg, terrainSeg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cTmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
      const h = terrainHeight(x, z);
      pos.setX(i, x); pos.setZ(i, z); pos.setY(i, h);
      // vertex colour by environment
      const n = fbm(x * 0.03, z * 0.03);
      if (env === 'alpine') {
        if (h > 52) cTmp.set('#eef4f8').lerp(new THREE.Color('#cfdce6'), n);
        else if (h > 28) cTmp.set('#6f7a80').lerp(new THREE.Color('#8b9499'), n).lerp(new THREE.Color('#e8eef3'), smooth(40, 58, h) * 0.8);
        else cTmp.set('#40593f').lerp(new THREE.Color('#5d7452'), n);
      } else if (env === 'desert') {
        cTmp.set('#b86e42').lerp(new THREE.Color('#d9945c'), n);
        if (h < -1.6) cTmp.lerp(new THREE.Color('#8f5738'), 0.5);
      } else if (env === 'coast') {
        cTmp.set('#8f7d5e').lerp(new THREE.Color('#b3a17c'), n);
      } else if (env === 'circuit') {
        cTmp.set('#466f34').lerp(new THREE.Color('#5a8641'), n);
      } else if (env === 'tokyo') {
        cTmp.set('#11131b').lerp(new THREE.Color('#1a1d2a'), n);
      } else {
        cTmp.set('#474d54').lerp(new THREE.Color('#5d656d'), n);
      }
      colors[i * 3] = cTmp.r; colors[i * 3 + 1] = cTmp.g; colors[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    terrain.name = 'terrain';
    group.add(terrain);
    disposables.push(geo, mat);
  }

  // -------------------------------------------------------------------------
  // Ocean (coast) — animated water plane
  // -------------------------------------------------------------------------
  let ocean = null;
  if (env === 'coast') {
    const geo = new THREE.PlaneGeometry(5200, 5200, 44, 44);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x13456f, roughness: 0.14, metalness: 0.35, clearcoat: 1.0, clearcoatRoughness: 0.08,
      envMapIntensity: 1.45, transparent: true, opacity: 0.94,
    });
    ocean = new THREE.Mesh(geo, mat);
    ocean.position.set(cx, -2.3, cz);
    ocean.name = 'ocean';
    ocean.renderOrder = -2;
    group.add(ocean);
    disposables.push(geo, mat);
  }

  // -------------------------------------------------------------------------
  // Road surface
  // -------------------------------------------------------------------------
  const uvTile = 26;
  {
    const kind = env === 'circuit' ? 'circuit' : 'street';
    const tex = makeRoadTexture(kind, trackDef.id.length);
    tex.wrapT = THREE.RepeatWrapping; tex.wrapS = THREE.ClampToEdgeWrapping;
    const roadGeo = makeRibbon(geom, { latL: -half, latR: half, yL: 0.0, yR: 0.0, vScale: uvTile, uL: 0, uR: 1, i0: 0, i1: N, wrap: true });
    // Fix seam UV: makeRibbon with i1=N includes sample 0 at end via wrap
    let roadMat;
    if (cfg.wetness > 0) {
      const rough = makeWetRoughnessTexture();
      rough.wrapT = THREE.RepeatWrapping; rough.wrapS = THREE.ClampToEdgeWrapping;
      roadMat = new THREE.MeshPhysicalMaterial({
        map: tex, roughnessMap: rough, roughness: 0.95, metalness: 0.12, color: 0xbfc4cc,
        clearcoat: 1.0, clearcoatRoughness: 0.09, envMapIntensity: 1.45,
      });
      disposables.push(rough);
    } else {
      roadMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.84, metalness: 0.04, color: 0xd6d8dc, envMapIntensity: 0.55 });
    }
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.receiveShadow = true;
    road.name = 'road';
    const loader = new THREE.TextureLoader();
    for (const [key, file] of [['normalMap', 'normal'], ['roughnessMap', 'rough']]) {
      const map = loader.load(`/textures/asphalt_${file}.png`);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.copy(tex.repeat);
      roadMat[key] = map;
      roadMat.normalScale.set(0.18, 0.18);
      disposables.push(map);
    }
    group.add(road);
    disposables.push(tex, roadGeo, roadMat);

    // Shoulders (outside the racing surface, below the barrier)
    const shoulderMat = new THREE.MeshStandardMaterial({ color: cfg.wetness > 0 ? 0x24272e : 0x4a4d53, roughness: 0.9, metalness: 0.02 });
    const sL = makeRibbon(geom, { latL: -half - 1.3, latR: -half + 0.02, yL: -0.035, yR: -0.015, vScale: uvTile, i0: 0, i1: N });
    const sR = makeRibbon(geom, { latL: half - 0.02, latR: half + 1.3, yL: -0.015, yR: -0.035, vScale: uvTile, i0: 0, i1: N });
    for (const g of [sL, sR]) { const m = new THREE.Mesh(g, shoulderMat); m.receiveShadow = true; group.add(m); disposables.push(g); }
    disposables.push(shoulderMat);
  }

  // Start/finish line & checkered strip
  {
    const checker = makeCheckerTexture();
    const pos = [], uvs = [], idx = [];
    const rows = [-2.6, 2.6];
    let vi = 0;
    for (const sOff of rows) {
      const i = geom.indexAtS(sOff);
      for (let k = 0; k <= 8; k++) {
        const lat = -half + (k / 8) * half * 2;
        pos.push(geom.px[i] + geom.rx[i] * lat, geom.py[i] + 0.022, geom.pz[i] + geom.rz[i] * lat);
        uvs.push(k / 8, sOff > 0 ? 1 : 0);
      }
    }
    for (let k = 0; k < 8; k++) {
      const a = k, b = k + 1, c = 9 + k, d = 9 + k + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ map: checker, roughness: 0.75, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const strip = new THREE.Mesh(g, m); strip.receiveShadow = true; group.add(strip);
    disposables.push(checker, m, g);
  }

  // Curbs for the permanent circuit
  if (env === 'circuit') {
    const curbTex = makeCurbTexture();
    curbTex.wrapT = THREE.RepeatWrapping;
    const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.62, metalness: 0.02 });
    for (const side of [-1, 1]) {
      const g = makeRibbon(geom, {
        latL: side === 1 ? half + 0.02 : -half - 0.95, latR: side === 1 ? half + 0.95 : -half - 0.02,
        yL: 0.015, yR: 0.035, vScale: 2.2, uL: 0, uR: 1, i0: 0, i1: N,
      });
      const m = new THREE.Mesh(g, curbMat); m.receiveShadow = true; group.add(m); disposables.push(g);
    }
    disposables.push(curbTex, curbMat);
  }

  // -------------------------------------------------------------------------
  // Barriers
  // -------------------------------------------------------------------------
  const barrierStyle = { city: 'wall', tokyo: 'wall', circuit: 'wall', coast: 'guardrail', alpine: 'guardrail', desert: 'guardrail' }[env] || 'wall';
  {
    const bTex = makeBarrierTexture(env === 'alpine' ? 'alpine' : env);
    bTex.wrapT = THREE.RepeatWrapping;
    const bMat = new THREE.MeshStandardMaterial({ map: bTex, roughness: 0.82, metalness: 0.06, side: THREE.DoubleSide });
    disposables.push(bTex, bMat);
    const wallH = env === 'city' || env === 'tokyo' ? 0.92 : env === 'circuit' ? 0.84 : 0.78;
    const innerLat = half + 0.32, topW = 0.44;
    const positions = [], uvs = [], indices = [];
    let vBase = 0;
    const addQuadStrip = (latA, yA, latB, yB, uA, uB) => {
      // one strip along all samples
      const start = positions.length / 3;
      for (let k = 0; k <= N; k++) {
        const i = k % N;
        const s = k * sp;
        positions.push(geom.px[i] + geom.rx[i] * latA, geom.py[i] + yA, geom.pz[i] + geom.rz[i] * latA);
        positions.push(geom.px[i] + geom.rx[i] * latB, geom.py[i] + yB, geom.pz[i] + geom.rz[i] * latB);
        // texture x = along road, texture y = height (stripe near top of wall)
        uvs.push(s / 5.2, uA, s / 5.2, uB);
      }
      for (let k = 0; k < N; k++) {
        const a = start + k * 2, b = a + 1, c = a + 2, d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    };
    for (const side of [-1, 1]) {
      const inLat = side * innerLat, outLat = side * (innerLat + topW);
      // Inner face: map UV so that top of texture (stripe) lands near barrier top. We'll use u=t, v=s; texture drawn with stripe at top of image (v=0?). CanvasTexture v=0 bottom by default flipY true -> image top maps to v=1. We draw stripe at canvas top → v near 1. So assign uA=1 at top? Simplify u coordinate = fraction from bottom: bottom 0, top 1 → stripe at top shows. But our texture's horizontal axis is x (u), vertical axis y (v)—we set UV u = heightFrac, v = s/5.2. Texture stripe is at canvas y=0..16 → after flipY maps to v_tex high, i.e. u_uv high. So inner face: bottom u=0, top u=1. Good.
      addQuadStrip(inLat, -0.25, inLat, wallH, 0.0, 1.0);     // inner face
      addQuadStrip(inLat, wallH, outLat, wallH, 1.0, 0.36);    // top
      addQuadStrip(outLat, wallH, outLat, -0.35, 0.36, 0.0);   // outer face
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    bg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    bg.setIndex(indices); bg.computeVertexNormals();
    const wall = new THREE.Mesh(bg, bMat);
    wall.castShadow = true; wall.receiveShadow = true; wall.name = 'barriers';
    group.add(wall);
    disposables.push(bg);

    if (barrierStyle === 'guardrail') {
      // Metal guard rail + posts + low concrete base
      const railMat = new THREE.MeshStandardMaterial({ color: env === 'desert' ? 0xb9bcc0 : 0xcfd5dc, metalness: 0.85, roughness: 0.34, envMapIntensity: 1.15, side: THREE.DoubleSide });
      for (const side of [-1, 1]) {
        // vertical rail strip
        const rp = [], ruv = [], ri = [];
        for (let k = 0; k <= N; k++) {
          const i = k % N;
          const lat = side * (half + 0.48);
          for (let r = 0; r < 2; r++) {
            const yy = r === 0 ? 0.46 : 0.78;
            rp.push(geom.px[i] + geom.rx[i] * lat, geom.py[i] + yy, geom.pz[i] + geom.rz[i] * lat);
            ruv.push(r, (k * sp) / 3);
          }
        }
        for (let k = 0; k < N; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; ri.push(a, c, b, b, c, d); }
        const rg = new THREE.BufferGeometry();
        rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
        rg.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2));
        rg.setIndex(ri); rg.computeVertexNormals();
        const rail = new THREE.Mesh(rg, railMat); rail.castShadow = true; group.add(rail); disposables.push(rg);
      }
      disposables.push(railMat);
      // posts
      const postGeo = new THREE.BoxGeometry(0.11, 1.05, 0.16);
      const postMat = new THREE.MeshStandardMaterial({ color: 0x5b626b, roughness: 0.55, metalness: 0.7 });
      const posts = [];
      const stepI = Math.max(1, Math.round((5.6 * detail + 2.2) / sp));
      for (let i = 0; i < N; i += stepI) {
        for (const side of [-1, 1]) {
          const lat = side * (half + 0.6);
          posts.push({ x: geom.px[i] + geom.rx[i] * lat, y: geom.py[i] + 0.48, z: geom.pz[i] + geom.rz[i] * lat, ry: geom.yaw[i] });
        }
      }
      addInstanced(group, postGeo, postMat, posts, { castShadow: false, name: 'railPosts' });
      disposables.push(postGeo, postMat);
    }

    // Neon barrier strip for Neo Tokyo
    if (env === 'tokyo') {
      const cols = [new THREE.Color('#00e5ff'), new THREE.Color('#ff2d7a'), new THREE.Color('#ffb703')];
      const pos = [], col = [], idx = [];
      let v = 0;
      for (const side of [-1, 1]) {
        const segLen = 14;
        for (let i0 = 0; i0 < N; i0 += segLen) {
          const c = cols[(Math.floor(i0 / segLen) + (side === 1 ? 0 : 1)) % cols.length].clone().multiplyScalar(2.2);
          const base = pos.length / 3;
          for (let k = 0; k <= segLen + 1; k++) {
            const i = (i0 + k) % N;
            const latA = side * (innerLat + 0.08), latB = side * (innerLat + 0.66);
            // strip on top of wall slightly toward road
            pos.push(geom.px[i] + geom.rx[i] * (side * (innerLat - 0.02)), geom.py[i] + wallH + 0.03, geom.pz[i] + geom.rz[i] * (side * (innerLat - 0.02)));
            pos.push(geom.px[i] + geom.rx[i] * (side * (innerLat + 0.1)), geom.py[i] + wallH + 0.03, geom.pz[i] + geom.rz[i] * (side * (innerLat + 0.1)));
            col.push(c.r, c.g, c.b, c.r, c.g, c.b);
          }
          for (let k = 0; k < segLen; k++) { const a = base + k * 2, b = a + 1, cc = a + 2, d = a + 3; idx.push(a, cc, b, b, cc, d); }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      const neon = new THREE.Mesh(g, m); group.add(neon); disposables.push(g, m);
    }
  }

  // -------------------------------------------------------------------------
  // Tunnels
  // -------------------------------------------------------------------------
  for (const tun of trackDef.tunnels || []) {
    const i0 = Math.round(tun.start * N), i1 = Math.round(tun.end * N);
    const wallLat = half + 1.25, tunH = 5.0;
    const concrete = new THREE.MeshStandardMaterial({ color: env === 'tokyo' ? 0x2c3140 : 0x7c7f84, roughness: 0.88, metalness: 0.05, side: THREE.DoubleSide });
    const pos = [], uv = [], idx = [];
    const strips = [
      // inner face left, right, roof
      { latA: -wallLat, yA: 4.75, latB: -wallLat, yB: -0.3 },
      { latA: wallLat, yA: -0.3, latB: wallLat, yB: 4.75 },
      { latA: -wallLat, yA: 4.75, latB: wallLat, yB: 4.75 },
    ];
    for (const st of strips) {
      const base = pos.length / 3;
      for (let k = 0; k <= i1 - i0; k++) {
        const i = (i0 + k) % N;
        pos.push(geom.px[i] + geom.rx[i] * st.latA, geom.py[i] + st.yA, geom.pz[i] + geom.rz[i] * st.latA);
        pos.push(geom.px[i] + geom.rx[i] * st.latB, geom.py[i] + st.yB, geom.pz[i] + geom.rz[i] * st.latB);
        uv.push(k * sp / 6, 0, k * sp / 6, 1);
      }
      for (let k = 0; k < i1 - i0; k++) { const a = base + k * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const shell = new THREE.Mesh(g, concrete); shell.receiveShadow = true; group.add(shell); disposables.push(g, concrete);

    // light strips
    const lightCol = env === 'tokyo' ? '#7fe9ff' : env === 'alpine' ? '#ffd9a0' : '#fff1cf';
    const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(lightCol).multiplyScalar(2.2), toneMapped: false, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const lp = [];
      for (let k = 0; k <= i1 - i0; k++) {
        const i = (i0 + k) % N;
        const lat = side * (wallLat - 0.06);
        lp.push(geom.px[i] + geom.rx[i] * lat, geom.py[i] + 4.15, geom.pz[i] + geom.rz[i] * lat);
        lp.push(geom.px[i] + geom.rx[i] * lat, geom.py[i] + 4.33, geom.pz[i] + geom.rz[i] * lat);
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
      // triangles along; since 2 verts per sample same xz with y diff → use ribbon along samples manually
      const li = [];
      for (let k = 0; k < i1 - i0; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; li.push(a, c, b, b, c, d); }
      lg.setIndex(li); lg.computeVertexNormals();
      const strip = new THREE.Mesh(lg, lm); group.add(strip); disposables.push(lg);
    }
    disposables.push(lm);
    // Portals
    const portalMat = new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.7, metalness: 0.2 });
    for (const sIdx of [i0, i1]) {
      const i = ((sIdx % N) + N) % N;
      const grp = new THREE.Group();
      grp.position.set(geom.px[i], geom.py[i], geom.pz[i]);
      grp.rotation.y = geom.yaw[i];
      for (const sd of [-1, 1]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.0, 1.1), portalMat);
        pil.position.set(sd * (wallLat + 0.55), 2.6, 0); pil.castShadow = true; grp.add(pil);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry((wallLat + 1.1) * 2, 0.9, 1.2), portalMat);
      top.position.set(0, 5.35, 0); top.castShadow = true; grp.add(top);
      const trim = new THREE.Mesh(new THREE.BoxGeometry((wallLat + 1.1) * 2, 0.1, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(lightCol).multiplyScalar(2.0), toneMapped: false }));
      trim.position.set(0, 4.88, 0.58); grp.add(trim);
      group.add(grp);
    }
    disposables.push(portalMat);
  }

  // -------------------------------------------------------------------------
  // Start/finish gantry
  // -------------------------------------------------------------------------
  {
    const i = 0;
    const gantry = new THREE.Group();
    gantry.position.set(geom.px[i], geom.py[i], geom.pz[i]);
    gantry.rotation.y = geom.yaw[i];
    const steel = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.45, metalness: 0.75, envMapIntensity: 1.1 });
    const gH = 6.6, gW = half + 1.9;
    for (const s of [-1, 1]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.55, gH, 0.8), steel);
      pil.position.set(s * gW, gH / 2 - 0.2, 0); pil.castShadow = true; gantry.add(pil);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.35, 1.3), steel);
      foot.position.set(s * gW, 0.0, 0); gantry.add(foot);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(gW * 2 + 0.8, 0.8, 0.85), steel);
    beam.position.set(0, gH - 0.4, 0); beam.castShadow = true; gantry.add(beam);
    const bannerTex = makeBillboardTexture('APEX VELOCITY', trackDef.name.toUpperCase() + '  ·  START / FINISH', '#0a1220', '#152b4a', '#ffffff');
    const bMat = new THREE.MeshBasicMaterial({ map: bannerTex, toneMapped: false });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(gW * 1.95, 2.2), bMat);
    banner.position.set(0, gH - 0.25, -0.44); banner.rotation.y = Math.PI;
    gantry.add(banner);
    const bannerBack = banner.clone(); bannerBack.position.z = 0.44; bannerBack.rotation.y = 0; gantry.add(bannerBack);
    // start lights
    const lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2d2d').multiplyScalar(2.6), toneMapped: false });
    for (let k = -2; k <= 2; k++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.12), lightMat);
      lamp.position.set(k * 0.85, gH - 1.85, -0.45); gantry.add(lamp);
    }
    group.add(gantry);
    disposables.push(steel, bannerTex, bMat, lightMat);
  }

  // -------------------------------------------------------------------------
  // Scenery by environment
  // -------------------------------------------------------------------------
  const decor = new THREE.Group(); decor.name = 'scenery'; group.add(decor);
  const cityFacadeTextures = [];
  const getFacade = (variant, night) => {
    const key = `${variant}|${night}|${env}`;
    if (!cityFacadeTextures[key]) {
      const tex = makeFacadeTexture(variant, night, trackDef.id.length + variant);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, color: 0xffffff, roughness: 0.62, metalness: night ? 0.25 : 0.2,
        emissive: night ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
        emissiveMap: night ? tex : null, emissiveIntensity: night ? 1.35 : 0,
      });
      cityFacadeTextures[key] = { tex, mat };
      disposables.push(tex, mat);
    }
    return cityFacadeTextures[key];
  };
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1); buildingGeo.translate(0, 0.5, 0); disposables.push(buildingGeo);

  // ---- Sidewalk strips for urban tracks ----
  if (env === 'city' || env === 'tokyo') {
    const swMat = new THREE.MeshStandardMaterial({ color: env === 'tokyo' ? 0x262a36 : 0x8a9098, roughness: 0.86, metalness: 0.04 });
    for (const side of [-1, 1]) {
      const latIn = side * (half + 1.15), latOut = side * (half + 5.6);
      const g = makeRibbon(geom, { latL: Math.min(latIn, latOut), latR: Math.max(latIn, latOut), yL: -0.06, yR: -0.06, vScale: 6, i0: 0, i1: N });
      const m = new THREE.Mesh(g, swMat); m.receiveShadow = true; group.add(m); disposables.push(g);
    }
    disposables.push(swMat);
  }

  // ---- City / Tokyo buildings ----
  if (env === 'city' || env === 'tokyo') {
    const night = env === 'tokyo';
    const buckets = {};
    const pushBuilding = (variant, x, y, z, ry, depth, height, width, tint) => {
      const key = String(variant);
      if (!buckets[key]) buckets[key] = [];
      buckets[key].push({ x, y, z, ry, sx: depth, sy: height, sz: width, color: tint });
    };
    const rowsDef = env === 'tokyo'
      ? [{ gap: 7.5, off: 0, minW: 14, maxW: 26, minH: 26, maxH: 118, chance: 0.94, step: 21 }, { gap: 7.5, off: 1, minW: 16, maxW: 30, minH: 30, maxH: 90, chance: 0.85, step: 26 }]
      : [{ gap: 8.5, off: 0, minW: 14, maxW: 26, minH: 14, maxH: 68, chance: 0.86, step: 25 }, { gap: 9, off: 1, minW: 18, maxW: 32, minH: 30, maxH: 110, chance: 0.78, step: 30 }];
    for (const rowDef of rowsDef) {
      for (const side of [-1, 1]) {
        let s = 8 + rnd() * 8;
        while (s < L - 12) {
          const wAlong = rowDef.minW + rnd() * (rowDef.maxW - rowDef.minW);
          const depth = wAlong * (0.75 + rnd() * 0.35);
          const step = wAlong + 4 + rnd() * (rowDef.step - wAlong * 0.7);
          const i = geom.indexAtS(s);
          if (!geom.tunnelAt(s) && rnd() < rowDef.chance) {
            let dist = half + 7.2 + depth / 2 + (rowDef.off ? 28 + rnd() * 8 : rnd() * 3);
            // In later rows occasionally skip / lower density
            const x = geom.px[i] + geom.rx[i] * side * dist;
            const z = geom.pz[i] + geom.rz[i] * side * dist;
            const gy = rowDef.off === 0 ? Math.min(terrainHeight(x, z), geom.py[i] - 0.4) : terrainHeight(x, z) - 0.4;
            const height = rowDef.minH + Math.pow(rnd(), env === 'tokyo' ? 1.4 : 1.7) * (rowDef.maxH - rowDef.minH);
            const variant = Math.floor(rnd() * 4);
            const tint = new THREE.Color().setHSL(0.58 + rnd() * 0.08, 0.08 + rnd() * 0.1, 0.72 + rnd() * 0.2);
            if (night) tint.setHSL(0.62 + rnd() * 0.1, 0.2, 0.75 + rnd() * 0.2);
            pushBuilding(variant, x, gy, z, geom.yaw[i] + (rnd() - 0.5) * 0.06, depth, height + 0.5, wAlong, tint);
          }
          s += step;
        }
      }
    }
    const facadeMats = {};
    for (const key of Object.keys(buckets)) {
      const f = getFacade(Number(key), night);
      facadeMats[key] = f.mat;
      const mesh = addInstanced(decor, buildingGeo, f.mat, buckets[key], { castShadow: quality !== 'low', name: 'buildings_' + key });
    }
    // Rooftop units + antennas
    const roofGeo = new THREE.BoxGeometry(1, 1, 1); roofGeo.translate(0, 0.5, 0); disposables.push(roofGeo);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.7, metalness: 0.35 });
    const roofList = [];
    for (const key of Object.keys(buckets)) {
      for (const b of buckets[key]) {
        if (rnd() < 0.55) {
          roofList.push({ x: b.x + (rnd() - 0.5) * b.sx * 0.4, y: b.y + b.sy, z: b.z + (rnd() - 0.5) * b.sz * 0.4, ry: b.ry, sx: 2.5 + rnd() * 3.5, sy: 1.2 + rnd() * 2.8, sz: 2.5 + rnd() * 3.5 });
        }
        if (b.sy > 60 && rnd() < 0.55) {
          roofList.push({ x: b.x, y: b.y + b.sy, z: b.z, ry: b.ry, sx: 0.28, sy: 4 + rnd() * 9, sz: 0.28 });
        }
      }
    }
    addInstanced(decor, roofGeo, roofMat, roofList, { name: 'rooftops' });
    disposables.push(roofMat);

    // Street lights
    {
      const poleParts = [];
      const pole = new THREE.CylinderGeometry(0.08, 0.12, 6.4, 6); pole.translate(0, 3.2, 0); poleParts.push(pole);
      const arm = new THREE.BoxGeometry(2.0, 0.09, 0.1); arm.translate(-0.95, 6.28, 0); poleParts.push(arm);
      const poleGeo = mergeGeometries(poleParts, false); disposables.push(poleGeo, pole, arm);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x343a44, roughness: 0.5, metalness: 0.7 });
      const lampGeo = new THREE.BoxGeometry(0.55, 0.09, 0.24); disposables.push(lampGeo);
      const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(env === 'tokyo' ? '#9fe8ff' : '#fff0cf').multiplyScalar(env === 'tokyo' ? 2.4 : 1.4), toneMapped: false });
      const poles = [], lamps = [];
      const stepL = Math.round((env === 'tokyo' ? 32 : 40) / sp);
      for (let i = 0; i < N; i += stepL) {
        const side = (Math.floor(i / stepL) % 2 === 0) ? 1 : -1;
        const lat = side * (half + 1.75);
        const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat, y = geom.py[i] - 0.04;
        const ry = geom.yaw[i] + (side === 1 ? 0 : Math.PI);
        poles.push({ x, y, z, ry });
        lamps.push({ x, y: y + 6.2, z, ry });
      }
      addInstanced(decor, poleGeo, poleMat, poles, { castShadow: false, name: 'streetPoles' });
      addInstanced(decor, lampGeo, lampMat, lamps, { name: 'streetLamps' });
      disposables.push(poleMat, lampMat);
    }

    // Trees along sidewalks
    {
      const trunkParts = [], leafParts = [];
      const trunk = new THREE.CylinderGeometry(0.13, 0.2, 2.2, 6); trunk.translate(0, 1.1, 0); colorize(trunk, '#4a3728'); trunkParts.push(trunk);
      const [dark, light] = env === 'tokyo' ? ['#1f3d3b', '#2f5d55'] : ['#3e6b3b', '#5b9048'];
      leafParts.push(...leafClump(1.35, 0, 3.3, 0, dark, 11), ...leafClump(0.95, 0.6, 4.2, 0.2, light, 12), ...leafClump(0.8, -0.7, 3.9, -0.3, light, 13));
      const treeGeo = mergeGeometries([...trunkParts, ...leafParts], false);
      const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
      const trees = [];
      const stepT = Math.round(23 / sp);
      for (let i = 0; i < N; i += stepT) {
        if (geom.tunnelAt(i * sp)) continue;
        for (const side of [-1, 1]) {
          if (rnd() < 0.25) continue;
          const lat = side * (half + 2.6 + rnd() * 1.2);
          trees.push({ x: geom.px[i] + geom.rx[i] * lat, y: geom.py[i] - 0.1, z: geom.pz[i] + geom.rz[i] * lat, ry: rnd() * 6.28, sx: 0.8 + rnd() * 0.35, sy: 0.8 + rnd() * 0.4, sz: 0.8 + rnd() * 0.35 });
        }
      }
      addInstanced(decor, treeGeo, treeMat, trees, { castShadow: quality === 'high' || quality === 'ultra', name: 'cityTrees' });
      disposables.push(treeGeo, treeMat, trunk, ...leafParts);
    }

    // Tokyo neon signs + billboards
    if (env === 'tokyo') {
      const neonGeo = new THREE.BoxGeometry(1, 1, 1); disposables.push(neonGeo);
      const neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const palette = ['#ff2d7a', '#00e5ff', '#ffb703', '#ff4d00', '#7b2cff', '#7bd389', '#ff006e', '#4cc9f0'];
      const signs = [];
      const stepS = Math.round(10 / sp);
      for (let i = 0; i < N; i += stepS) {
        if (geom.tunnelAt(i * sp)) continue;
        if (rnd() < 0.28) continue;
        const side = rnd() < 0.5 ? -1 : 1;
        const lat = side * (half + 7.6 + rnd() * 1.2);
        const h = 2.4 + rnd() * 5.5;
        const y = geom.py[i] + 4.5 + rnd() * 12;
        const vertical = rnd() < 0.6;
        const col = new THREE.Color(palette[Math.floor(rnd() * palette.length)]).multiplyScalar(2.4);
        signs.push({ x: geom.px[i] + geom.rx[i] * lat, y, z: geom.pz[i] + geom.rz[i] * lat, ry: geom.yaw[i], sx: 0.18, sy: vertical ? h : 1.0 + rnd() * 1.2, sz: vertical ? 0.9 + rnd() * 0.6 : h * 0.9, color: col });
      }
      addInstanced(decor, neonGeo, neonMat, signs, { name: 'neonSigns' });
      disposables.push(neonMat);

      // Big text billboards
      const texts = [
        ['NEO TOKYO', 'MIDNIGHT CIRCUIT', '#ff2d7a', '#3a0ca3', '#67e8f9'],
        ['APEX', 'VELOCITY ENERGY', '#00e5ff', '#023e8a', '#ffffff'],
        ['DRIFT', 'KING OF THE NIGHT', '#ffb703', '#d00000', '#111318'],
        ['VOLT', 'HYPER HYBRID', '#7b2cff', '#00e5ff', '#f8f9fa'],
        ['24H', 'TOKYO · RAIN · SPEED', '#ff4d00', '#ff006e', '#ffe600'],
        ['ZENITH', 'RACING FUEL', '#00f5d4', '#0077ff', '#ffffff'],
      ];
      for (let b = 0; b < 6; b++) {
        const t = texts[b % texts.length];
        const tex = makeBillboardTexture(t[0], t[1], t[2], t[3], t[4]);
        const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide, color: new THREE.Color(1.5, 1.5, 1.5) });
        const frac = 0.1 + b * 0.15 + rnd() * 0.02;
        const i = geom.indexAtS(frac * L);
        const side = b % 2 === 0 ? -1 : 1;
        const lat = side * (half + 8.6);
        const board = new THREE.Mesh(new THREE.PlaneGeometry(13, 4.8), mat);
        board.position.set(geom.px[i] + geom.rx[i] * lat, geom.py[i] + 9.5 + rnd() * 4, geom.pz[i] + geom.rz[i] * lat);
        const yaw = geom.yaw[i];
        board.rotation.y = yaw + (side === 1 ? -Math.PI / 2 : Math.PI / 2);
        decor.add(board);
        // support posts
        const pm = new THREE.MeshStandardMaterial({ color: 0x1a1d26, roughness: 0.5, metalness: 0.6 });
        for (const off of [-4.5, 4.5]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 12, 0.22), pm);
          post.position.set(geom.px[i] + geom.rx[i] * lat + Math.cos(yaw) * off, geom.py[i] + 4.5, geom.pz[i] + geom.rz[i] * lat - Math.sin(yaw) * off);
          decor.add(post);
        }
        disposables.push(tex, mat, pm);
      }
      // Overhead neon arches
      for (const frac of [0.14, 0.46, 0.78]) {
        const i = geom.indexAtS(frac * L);
        const arch = new THREE.Group();
        arch.position.set(geom.px[i], geom.py[i], geom.pz[i]); arch.rotation.y = geom.yaw[i];
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(frac < 0.2 ? '#00e5ff' : frac < 0.6 ? '#ff2d7a' : '#ffb703').multiplyScalar(2.3), toneMapped: false });
        for (const s of [-1, 1]) {
          const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.1, 0.22), mat); p.position.set(s * (half + 0.9), 3.0, 0); arch.add(p);
        }
        const top = new THREE.Mesh(new THREE.BoxGeometry((half + 1.0) * 2, 0.22, 0.22), mat); top.position.set(0, 6.05, 0); arch.add(top);
        const signTex = makeBillboardTexture(frac < 0.2 ? 'NEO TOKYO' : frac < 0.6 ? 'APEX' : 'MIDNIGHT', 'SECTOR ' + Math.round(frac * 100), '#0a1022', '#151f3a', '#67e8f9');
        const sm = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, side: THREE.DoubleSide });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.9), sm); plane.position.set(0, 6.05, 0); arch.add(plane);
        decor.add(arch); disposables.push(mat, signTex, sm);
      }
    } else {
      // Meridian billboards
      const texts = [
        ['MERIDIAN GP', 'ROUND 07 · DOWNTOWN CIRCUIT', '#00b4d8', '#3a0ca3', '#ffffff'],
        ['APEX', 'FEEL THE VELOCITY', '#ff7a18', '#d00000', '#111318'],
        ['ORBIT', 'PERFORMANCE TYRES', '#7bd389', '#0077ff', '#ffffff'],
        ['NEXUS', 'TURBO ENERGY', '#ffb703', '#ff4d00', '#111318'],
      ];
      for (let b = 0; b < 4; b++) {
        const t = texts[b];
        const tex = makeBillboardTexture(t[0], t[1], t[2], t[3], t[4]);
        const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
        const frac = 0.12 + b * 0.22;
        const i = geom.indexAtS(frac * L);
        const side = b % 2 === 0 ? -1 : 1;
        const lat = side * (half + 8.4);
        const board = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.1), mat);
        board.position.set(geom.px[i] + geom.rx[i] * lat, geom.py[i] + 8.6, geom.pz[i] + geom.rz[i] * lat);
        board.rotation.y = geom.yaw[i] + (side === 1 ? -Math.PI / 2 : Math.PI / 2);
        board.castShadow = false;
        decor.add(board);
        const pm = new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.6, metalness: 0.5 });
        for (const off of [-4, 4]) {
          const yaw = geom.yaw[i];
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 11, 0.24), pm);
          post.position.set(geom.px[i] + geom.rx[i] * lat + Math.cos(yaw) * off, geom.py[i] + 4.0, geom.pz[i] + geom.rz[i] * lat - Math.sin(yaw) * off);
          decor.add(post);
        }
        disposables.push(tex, mat, pm);
      }
    }
  }

  // ---- Coastal scenery ----
  if (env === 'coast') {
    // Palms
    const parts = [];
    const trunk = new THREE.CylinderGeometry(0.15, 0.26, 5.6, 6); trunk.translate(0, 2.8, 0); trunk.rotateZ(0.06); colorize(trunk, '#6b4f36'); parts.push(trunk);
    for (let k = 0; k < 7; k++) {
      const leaf = new THREE.BoxGeometry(0.42, 0.1, 3.0);
      leaf.translate(0, 0, 1.45); leaf.rotateX(-0.36); leaf.rotateY((k / 7) * Math.PI * 2);
      leaf.translate(0, 5.55, 0); colorize(leaf, k % 2 ? '#2f6b3c' : '#3b8148'); parts.push(leaf);
    }
    const nut = new THREE.IcosahedronGeometry(0.42, 0); nut.translate(0, 5.35, 0); colorize(nut, '#4a3a26'); parts.push(nut);
    const palmGeo = mergeGeometries(parts, false);
    const palmMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
    const palms = [];
    const stepP = Math.round(14 / sp);
    for (let i = 0; i < N; i += stepP) {
      for (const side of [-1, 1]) {
        if (rnd() < 0.35) continue;
        const lat = side * (half + 3.2 + rnd() * 5.5);
        const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
        const y = Math.max(terrainHeight(x, z), -2.25);
        if (y < -1.9) continue;
        palms.push({ x, y: y - 0.15, z, ry: rnd() * 6.28, sx: 0.85 + rnd() * 0.35, sy: 0.85 + rnd() * 0.45, sz: 0.85 + rnd() * 0.35 });
      }
    }
    addInstanced(decor, palmGeo, palmMat, palms, { castShadow: quality !== 'low', name: 'palms' });
    disposables.push(palmGeo, palmMat);

    // Support pillars under elevated causeway sections
    {
      const pillarGeo = new THREE.BoxGeometry(1.2, 1, 1.6); pillarGeo.translate(0, 0.5, 0); disposables.push(pillarGeo);
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0xbdb7a8, roughness: 0.9, metalness: 0.02 });
      const pillars = [];
      const stepPi = Math.round(15 / sp);
      for (let i = 0; i < N; i += stepPi) {
        const h = geom.py[i] + 2.3; // from water level -2.3 up to road
        if (h < 1.5) continue;
        for (const side of [-1, 1]) {
          const lat = side * (half - 2.5);
          pillars.push({ x: geom.px[i] + geom.rx[i] * lat, y: -2.6, z: geom.pz[i] + geom.rz[i] * lat, ry: geom.yaw[i], sx: 1, sy: h - 0.1, sz: 1 });
        }
      }
      addInstanced(decor, pillarGeo, pillarMat, pillars, { name: 'causewayPillars' });
      disposables.push(pillarMat);
    }
    // Small coastal villas on the inland side
    {
      const villaMat = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.8, metalness: 0.05 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0xb9583a, roughness: 0.7, metalness: 0.05 });
      const vg = new THREE.BoxGeometry(1, 1, 1); vg.translate(0, 0.5, 0); disposables.push(vg);
      const rg = new THREE.ConeGeometry(0.75, 0.4, 4); rg.rotateY(Math.PI / 4); rg.translate(0, 1.03, 0); disposables.push(rg);
      const villas = [], roofs = [];
      for (let k = 0; k < 14; k++) {
        const frac = (k + 0.3) / 14;
        const i = geom.indexAtS(frac * L);
        const side = k % 3 === 0 ? 1 : -1;
        if (geom.tunnelAt(frac * L)) continue;
        const depth = 7 + rnd() * 4, width = 9 + rnd() * 5;
        const lat = side * (half + 15 + rnd() * 8 + depth / 2);
        const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
        const y = terrainHeight(x, z);
        if (y < -1.2) continue;
        villas.push({ x, y: y - 0.1, z, ry: geom.yaw[i], sx: depth, sy: 5.0, sz: width });
        roofs.push({ x, y: y + 4.75, z, ry: geom.yaw[i], sx: depth * 1.08, sy: 2.6, sz: width * 1.08 });
      }
      addInstanced(decor, vg, villaMat, villas, { castShadow: false, name: 'villas' });
      addInstanced(decor, rg, roofMat, roofs, { name: 'villaRoofs' });
      disposables.push(villaMat, roofMat);
    }
    // Lighthouse landmark
    {
      const i = geom.indexAtS(0.86 * L);
      const side = 1;
      const lat = side * (half + 22);
      const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
      const y = Math.max(terrainHeight(x, z), -2.0);
      const lh = new THREE.Group(); lh.position.set(x, y, z);
      const towerMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.7 });
      const redMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.65 });
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 16, 14), towerMat); tw.position.y = 8; lh.add(tw);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.15, 3.2, 14), redMat); stripe.position.y = 8.5; lh.add(stripe);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 1.2, 12), redMat); cap.position.y = 16.6; lh.add(cap);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 2.0, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff3b0').multiplyScalar(2.2), toneMapped: false })); lamp.position.y = 18.2; lh.add(lamp);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.8, 12), redMat); roof.position.y = 20.1; lh.add(roof);
      decor.add(lh);
      disposables.push(towerMat, redMat, lamp.material);
    }
  }

  // ---- Alpine scenery ----
  if (env === 'alpine') {
    // Pines
    const parts = [];
    const trunk = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 6); trunk.translate(0, 1.1, 0); colorize(trunk, '#4a3425'); parts.push(trunk);
    for (let k = 0; k < 4; k++) {
      const cone = new THREE.ConeGeometry(1.65 - k * 0.32, 2.5, 7);
      cone.translate(0, 2.5 + k * 1.55, 0);
      colorize(cone, k === 3 ? '#d8e4ea' : (k % 2 ? '#214a35' : '#2c5d41'));
      parts.push(cone);
    }
    const pineGeo = mergeGeometries(parts, false);
    const pineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
    const pines = [];
    const attempts = Math.round(420 * detail);
    for (let k = 0; k < attempts; k++) {
      const frac = rnd();
      const i = geom.indexAtS(frac * L);
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (half + 5.5 + Math.pow(rnd(), 1.3) * 62);
      const x = geom.px[i] + geom.rx[i] * lat + (rnd() - 0.5) * 10;
      const z = geom.pz[i] + geom.rz[i] * lat + (rnd() - 0.5) * 10;
      const nt = nearestTrack(x, z);
      if (nt.dist < half + 4.4) continue;
      const y = terrainHeight(x, z);
      if (y > 55) continue;
      pines.push({ x, y: y - 0.1, z, ry: rnd() * 6.28, sx: 0.75 + rnd() * 0.7, sy: 0.8 + rnd() * 0.9, sz: 0.75 + rnd() * 0.7 });
    }
    addInstanced(decor, pineGeo, pineMat, pines, { castShadow: quality !== 'low', name: 'pines' });
    disposables.push(pineGeo, pineMat);
    // Rocks
    const rockGeo = new THREE.DodecahedronGeometry(1, 0); disposables.push(rockGeo);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7d858c, roughness: 0.92, flatShading: true });
    const rocks = [];
    for (let k = 0; k < 150; k++) {
      const i = Math.floor(rnd() * N);
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (half + 4.0 + rnd() * 30);
      const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
      if (nearestTrack(x, z).dist < half + 3.4) continue;
      const y = terrainHeight(x, z);
      const sc = 0.6 + rnd() * 2.4;
      rocks.push({ x, y: y + sc * 0.2, z, ry: rnd() * 6.28, rx: rnd(), sx: sc * (1 + rnd() * 0.6), sy: sc * (0.6 + rnd() * 0.5), sz: sc * (1 + rnd() * 0.6) });
    }
    addInstanced(decor, rockGeo, rockMat, rocks, { name: 'alpineRocks' });
    disposables.push(rockMat);
    // Distant peaks
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x7e8b97, roughness: 0.95, flatShading: true });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xeef4f8, roughness: 0.85, flatShading: true });
    for (let k = 0; k < 9; k++) {
      const ang = (k / 9) * Math.PI * 2 + rnd() * 0.4;
      const rad = 620 + rnd() * 280;
      const px = cx + Math.cos(ang) * rad, pz = cz + Math.sin(ang) * rad;
      const h = 130 + rnd() * 150, r = 110 + rnd() * 90;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6, 3), peakMat);
      peak.position.set(px, h / 2 + 20, pz); peak.rotation.y = rnd() * 6;
      decor.add(peak);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.45, h * 0.45, 6, 1), snowMat);
      cap.position.set(px, h * 0.79 + 20, pz); cap.rotation.y = peak.rotation.y;
      decor.add(cap);
    }
    disposables.push(peakMat, snowMat);
    // Red snow poles along sharp corners
    const markerMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.5 });
    const markerGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.0, 5); disposables.push(markerGeo);
    const markers = [];
    for (let i = 0; i < N; i += Math.round(10 / sp)) {
      for (const side of [-1, 1]) {
        if (Math.abs(geom.curvatureSmooth[i]) < 0.012) continue;
        const lat = side * (half + 1.2);
        markers.push({ x: geom.px[i] + geom.rx[i] * lat, y: geom.py[i] + 0.95, z: geom.pz[i] + geom.rz[i] * lat });
      }
    }
    addInstanced(decor, markerGeo, markerMat, markers, { name: 'snowPoles' });
    disposables.push(markerMat);
  }

  // ---- Desert scenery ----
  if (env === 'desert') {
    // Mesas (layered rock formations)
    const strata = ['#8f4a2c', '#b55f36', '#d07a45', '#e2a067', '#b9633c', '#96502f'];
    const makeMesaGeo = (seed) => {
      const R = rng(seed);
      const geo = new THREE.CylinderGeometry(0.55 + R() * 0.25, 1.0, 1, 9, 5);
      geo.translate(0, 0.5, 0);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      // Perturb vertices for organic profile
      for (let i = 0; i < pos.count; i++) {
        const yy = pos.getY(i);
        const ang = Math.atan2(pos.getZ(i), pos.getX(i));
        const k = 1 + 0.18 * Math.sin(ang * 3 + seed) + 0.1 * Math.sin(ang * 5 + yy * 9 + seed * 2);
        pos.setX(i, pos.getX(i) * k);
        pos.setZ(i, pos.getZ(i) * k);
        c.set(strata[Math.floor((yy * 5.2 + 0.2) % strata.length)]);
        colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      return geo;
    };
    const mesaMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true });
    for (let k = 0; k < 9; k++) {
      const i = geom.indexAtS((k / 9 + 0.04) * L);
      const side = k % 2 === 0 ? 1 : -1;
      const lat = side * (half + 36 + rnd() * 46);
      const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
      const geo = makeMesaGeo(k * 17 + 3);
      const mesa = new THREE.Mesh(geo, mesaMat);
      const sc = 26 + rnd() * 38;
      mesa.scale.set(sc, 24 + rnd() * 36, sc * (0.7 + rnd() * 0.5));
      mesa.position.set(x, terrainHeight(x, z) - 1.5, z);
      mesa.rotation.y = rnd() * 6.28;
      mesa.castShadow = false;
      decor.add(mesa);
      disposables.push(geo);
    }
    disposables.push(mesaMat);

    // Cacti
    const cactusParts = [];
    const body = new THREE.CylinderGeometry(0.32, 0.38, 4.2, 8); body.translate(0, 2.1, 0); colorize(body, '#3f7a43'); cactusParts.push(body);
    const cap = new THREE.SphereGeometry(0.32, 8, 6); cap.translate(0, 4.2, 0); colorize(cap, '#3f7a43'); cactusParts.push(cap);
    const armGeo = (side, y, len) => {
      const a = new THREE.CylinderGeometry(0.18, 0.2, len, 6); a.translate(side * 0.72, y, 0); colorize(a, '#397040');
      const b = new THREE.CylinderGeometry(0.18, 0.2, 0.9, 6); b.rotateZ(Math.PI / 2); b.translate(side * 0.45, y - len / 2 + 0.4, 0); colorize(b, '#397040');
      return [a, b];
    };
    cactusParts.push(...armGeo(1, 2.3, 1.6), ...armGeo(-1, 2.9, 1.3));
    const cactusGeo = mergeGeometries(cactusParts, false);
    const cactusMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const cacti = [];
    for (let k = 0; k < 85; k++) {
      const i = Math.floor(rnd() * N);
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (half + 4.5 + rnd() * 42);
      const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
      if (nearestTrack(x, z).dist < half + 3.8) continue;
      const y = terrainHeight(x, z);
      const sc = 0.7 + rnd() * 0.9;
      cacti.push({ x, y: y - 0.1, z, ry: rnd() * 6.28, sx: sc, sy: sc * (0.8 + rnd() * 0.4), sz: sc });
    }
    addInstanced(decor, cactusGeo, cactusMat, cacti, { castShadow: quality !== 'low', name: 'cacti' });
    disposables.push(cactusGeo, cactusMat);
    // Rocks & scrub
    const rockGeo = new THREE.DodecahedronGeometry(1, 0); disposables.push(rockGeo);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9a5a3a, roughness: 0.93, flatShading: true });
    const rocks = [];
    for (let k = 0; k < 140; k++) {
      const i = Math.floor(rnd() * N);
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (half + 3.6 + rnd() * 50);
      const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
      if (nearestTrack(x, z).dist < half + 3.2) continue;
      const sc = 0.4 + rnd() * 1.8;
      rocks.push({ x, y: terrainHeight(x, z) + sc * 0.2, z, ry: rnd() * 6.28, rx: rnd(), sx: sc * (1 + rnd() * 0.5), sy: sc * (0.5 + rnd() * 0.5), sz: sc });
    }
    addInstanced(decor, rockGeo, rockMat, rocks, { name: 'desertRocks' });
    // Dry bushes
    const bushGeo = new THREE.IcosahedronGeometry(0.7, 0); bushGeo.scale(1.3, 0.7, 1.3); disposables.push(bushGeo);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x8a7a45, roughness: 0.95 });
    const bushes = [];
    for (let k = 0; k < 120; k++) {
      const i = Math.floor(rnd() * N); const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (half + 4 + rnd() * 40);
      const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
      if (nearestTrack(x, z).dist < half + 3.5) continue;
      const sc = 0.5 + rnd() * 1.2;
      bushes.push({ x, y: terrainHeight(x, z) + 0.2, z, ry: rnd() * 6.28, sx: sc, sy: sc, sz: sc });
    }
    addInstanced(decor, bushGeo, bushMat, bushes, { name: 'desertBushes' });
    disposables.push(rockMat, bushMat);

    // Distant red mountains
    const farMat = new THREE.MeshStandardMaterial({ color: 0xa5603a, roughness: 0.95, flatShading: true });
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + 0.3;
      const rad = 750 + rnd() * 240;
      const m = new THREE.Mesh(new THREE.ConeGeometry(170 + rnd() * 110, 110 + rnd() * 120, 5, 2), farMat);
      m.position.set(cx + Math.cos(ang) * rad, 40, cz + Math.sin(ang) * rad);
      m.rotation.y = rnd() * 6;
      decor.add(m);
    }
    disposables.push(farMat);
  }

  // ---- Circuit scenery ----
  if (env === 'circuit') {
    // Grandstands + pit complex
    const crowdTex = makeCrowdTexture(); disposables.push(crowdTex);
    const crowdMat = new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 0.9 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d2633, roughness: 0.5, metalness: 0.5 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x1f6fd0, roughness: 0.5 });
    const buildStand = (s, side, len, depth, rows) => {
      const i = geom.indexAtS(s);
      const grp = new THREE.Group();
      grp.position.set(geom.px[i], geom.py[i], geom.pz[i]);
      grp.rotation.y = geom.yaw[i] + (side === 1 ? 0 : Math.PI);
      // local -X points toward track when side=1; for side=-1 rotated PI so local -X points toward track
      const baseLat = -(half + 4.2); // local x position of front edge (toward track)
      const stepH = 0.62, stepD = depth / rows;
      for (let r = 0; r < rows; r++) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(stepD, stepH * (r + 1), len), r === rows - 1 ? accentMat : concreteMat);
        seat.position.set(baseLat - stepD * (r + 0.5), stepH * (r + 1) / 2 - 0.2, 0);
        seat.castShadow = true; seat.receiveShadow = true; grp.add(seat);
        if (r > 0) {
          const crowd = new THREE.Mesh(new THREE.PlaneGeometry(len, stepH * 0.95), crowdMat);
          crowd.position.set(baseLat - stepD * r + 0.03, stepH * r - 0.2 + stepH * 0.6, 0);
          crowd.rotation.y = Math.PI / 2; // faces local -X (toward track)
          grp.add(crowd);
        }
      }
      // roof
      const roof = new THREE.Mesh(new THREE.BoxGeometry(depth + 3.5, 0.28, len + 1), roofMat);
      roof.position.set(baseLat - depth / 2 - 0.4, rows * stepH + 3.4, 0); roof.castShadow = true; grp.add(roof);
      for (const zz of [-len / 2 + 0.8, 0, len / 2 - 0.8]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.3, rows * stepH + 3.4, 0.3), roofMat);
        col.position.set(baseLat - depth + 0.3, (rows * stepH + 3.4) / 2 - 0.2, zz); grp.add(col);
      }
      decor.add(grp);
    };
    buildStand(0.035 * L, 1, 48, 11, 9);
    buildStand(0.11 * L, -1, 34, 10, 8);
    buildStand(0.44 * L, 1, 32, 10, 8);
    buildStand(0.72 * L, -1, 36, 10, 8);
    // Pit building along start straight (left side)
    {
      const i = geom.indexAtS(0.075 * L);
      const pit = new THREE.Group();
      pit.position.set(geom.px[i], geom.py[i], geom.pz[i]);
      pit.rotation.y = geom.yaw[i] + Math.PI;
      const body = new THREE.Mesh(new THREE.BoxGeometry(9, 9, 86), new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.7, metalness: 0.15 }));
      body.position.set(-(half + 6.5 + 4.5), 4.4, 0); body.castShadow = true; pit.add(body);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.6, 80), new THREE.MeshStandardMaterial({ color: 0x15385c, roughness: 0.12, metalness: 0.7, envMapIntensity: 1.6 }));
      glass.position.set(-(half + 6.5 + 0.1), 6.2, 0); pit.add(glass);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.2, 86), accentMat);
      stripe.position.set(-(half + 6.5 + 0.05), 2.2, 0); pit.add(stripe);
      const tex = makeBillboardTexture('VELOCITA', 'GRAND PRIX CIRCUIT · PIT LANE', '#0f2540', '#1f6fd0', '#ffffff');
      const signMat = new THREE.MeshBasicMaterial({ map: tex });
      for (const zz of [-28, 0, 28]) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(20, 4.2), signMat);
        sign.position.set(-(half + 6.5 + 0.02), 8.2, zz); sign.rotation.y = -Math.PI / 2; pit.add(sign);
      }
      // roof canopy
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.32, 88), roofMat);
      canopy.position.set(-(half + 6.5 + 4.0), 9.4, 0); canopy.castShadow = true; pit.add(canopy);
      decor.add(pit);
      disposables.push(tex, signMat);
    }
    // Sponsor boards along barriers
    {
      const sponsors = [
        ['APEX VELOCITY', 'OFFICIAL RACING SERIES', '#07101f', '#12315c', '#00e5ff'],
        ['ORBIT', 'PERFORMANCE TYRES', '#ffb703', '#d00000', '#111318'],
        ['NEXUS', 'TURBO ENERGY', '#00b4d8', '#3a0ca3', '#ffffff'],
        ['VELOCITA', 'GRAND PRIX', '#e63946', '#111318', '#ffffff'],
        ['ZENITH', 'RACING FUEL', '#7bd389', '#0077ff', '#ffffff'],
      ];
      const boardMats = sponsors.map((sp) => ({ mat: new THREE.MeshBasicMaterial({ map: makeBillboardTexture(sp[0], sp[1], sp[2], sp[3], sp[4]) }), w: 7.5 }));
      const boardGeo = new THREE.PlaneGeometry(1, 1); disposables.push(boardGeo);
      for (let k = 0; k < 14; k++) {
        const frac = (k + 0.3) / 14;
        const i = geom.indexAtS(frac * L);
        const side = k % 2 === 0 ? 1 : -1;
        if (geom.tunnelAt(frac * L)) continue;
        const sp = boardMats[k % boardMats.length];
        const board = new THREE.Mesh(boardGeo, sp.mat);
        const lat = side * (half + 2.4);
        board.scale.set(7.5, 1.25, 1);
        board.position.set(geom.px[i] + geom.rx[i] * lat, geom.py[i] + 0.95, geom.pz[i] + geom.rz[i] * lat);
        board.rotation.y = geom.yaw[i] + (side === 1 ? -Math.PI / 2 : Math.PI / 2);
        decor.add(board);
      }
      for (const b of boardMats) disposables.push(b.mat, b.mat.map);
    }
    // Tire stacks at corners
    {
      const tire = new THREE.TorusGeometry(0.34, 0.16, 8, 14); tire.rotateX(Math.PI / 2); disposables.push(tire);
      const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
      const stacks = [];
      for (let i = 0; i < N; i += Math.round(5 / sp)) {
        if (Math.abs(geom.curvatureSmooth[i]) < 0.013) continue;
        for (const side of [-1, 1]) {
          if (rnd() < 0.55) continue;
          const lat = side * (half + 1.0);
          const x = geom.px[i] + geom.rx[i] * lat, z = geom.pz[i] + geom.rz[i] * lat;
          const n = 2 + Math.floor(rnd() * 2);
          for (let k = 0; k < n; k++) stacks.push({ x, y: geom.py[i] + 0.18 + k * 0.28, z, sx: 1, sy: 1, sz: 1 });
        }
      }
      addInstanced(decor, tire, tireMat, stacks, { name: 'tireStacks' });
      disposables.push(tireMat);
    }
    // Trees around the circuit
    {
      const parts = [];
      const trunk = new THREE.CylinderGeometry(0.22, 0.34, 3.4, 6); trunk.translate(0, 1.7, 0); colorize(trunk, '#57412e'); parts.push(trunk);
      parts.push(...leafClump(2.4, 0, 5.2, 0, '#3f7a3a', 21), ...leafClump(1.7, 1.2, 6.4, 0.4, '#4d8c44', 22), ...leafClump(1.5, -1.3, 6.2, -0.5, '#356b32', 23));
      const geo = mergeGeometries(parts, false);
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
      const trees = [];
      for (let k = 0; k < 130; k++) {
        const i = Math.floor(rnd() * N); const side = rnd() < 0.5 ? -1 : 1;
        const lat = side * (half + 16 + rnd() * 70);
        const x = geom.px[i] + geom.rx[i] * lat + (rnd() - 0.5) * 30, z = geom.pz[i] + geom.rz[i] * lat + (rnd() - 0.5) * 30;
        if (nearestTrack(x, z).dist < half + 13) continue;
        const sc = 0.8 + rnd() * 0.9;
        trees.push({ x, y: terrainHeight(x, z) - 0.1, z, ry: rnd() * 6.28, sx: sc, sy: sc * (0.85 + rnd() * 0.3), sz: sc });
      }
      addInstanced(decor, geo, mat, trees, { castShadow: quality === 'high' || quality === 'ultra', name: 'circuitTrees' });
      disposables.push(geo, mat);
    }
  }

  // ---- Checkpoint gates ----
  const checkpoints = [];
  if (trackDef._checkpointMode) { /* filled by caller via addCheckpointGates */ }

  function addCheckpointGates() {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#00e5ff').multiplyScalar(1.9), toneMapped: false });
    for (let k = 1; k <= 8; k++) {
      const s = ((k % 8) / 8) * L;
      const i = geom.indexAtS(s);
      const grp = new THREE.Group();
      grp.position.set(geom.px[i], geom.py[i], geom.pz[i]); grp.rotation.y = geom.yaw[i];
      for (const sd of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 5.6, 0.14), mat); p.position.set(sd * (half + 0.55), 2.8, 0); grp.add(p);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry((half + 0.62) * 2, 0.14, 0.14), mat); top.position.set(0, 5.6, 0); grp.add(top);
      const beam = new THREE.Mesh(new THREE.BoxGeometry((half - 0.4) * 2, 0.06, 0.04), mat); beam.position.set(0, 5.2, 0); grp.add(beam);
      group.add(grp);
      checkpoints.push(grp);
    }
    disposables.push(mat);
  }

  // -------------------------------------------------------------------------
  // Update loop
  // -------------------------------------------------------------------------
  let flash = 0, nextFlash = 3 + Math.random() * 6, elapsedT = 0;
  const oceanPos = ocean ? ocean.geometry.attributes.position : null;
  const oceanBase = oceanPos ? Float32Array.from(oceanPos.array) : null;
  function update(dt, elapsed, camera, focusPos) {
    elapsedT = elapsed;
    sky.position.copy(camera.position);
    sky.material.uniforms.time.value = elapsed;
    // sun follows focus for crisp shadows
    const fp = focusPos || camera.position;
    sun.position.set(fp.x + sunDir.x * 170, fp.y + sunDir.y * 170 + 10, fp.z + sunDir.z * 170);
    sun.target.position.set(fp.x, fp.y, fp.z);
    sun.target.updateMatrixWorld();
    // lightning
    if (cfg.lightning) {
      nextFlash -= dt;
      if (nextFlash <= 0) { flash = 0.9; nextFlash = 3.5 + Math.random() * 8; }
      flash = Math.max(0, flash - dt * 3.2);
      sky.material.uniforms.flash.value = flash * (0.6 + 0.4 * Math.sin(elapsed * 90));
      hemi.intensity = cfg.hemiIntensity * (1 + flash * 1.8);
    }
    // ocean waves
    if (oceanPos) {
      const arr = oceanPos.array;
      for (let i = 0; i < oceanPos.count; i++) {
        const x = oceanBase[i * 3], z = oceanBase[i * 3 + 2];
        arr[i * 3 + 1] = Math.sin(x * 0.012 + elapsed * 0.9) * 0.55 + Math.cos(z * 0.014 + elapsed * 0.7) * 0.45 + Math.sin((x + z) * 0.03 + elapsed * 1.4) * 0.18;
      }
      oceanPos.needsUpdate = true;
      if (Math.floor(elapsed * 10) % 3 === 0) ocean.geometry.computeVertexNormals();
    }
  }

  function dispose() {
    scene.remove(group); scene.remove(sky); scene.remove(hemi); scene.remove(sun); scene.remove(sun.target);
    if (scene.environment === envMap) scene.environment = null;
    disposables.forEach((d) => { try { d.dispose && d.dispose(); } catch { /* ignore */ } });
    group.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry.userData.kept) { try { o.geometry.dispose(); } catch { /* ignore */ } } });
    if (sun.shadow.map) sun.shadow.map.dispose();
  }

  return {
    group, sky, sun, hemi, envMap, cfg, checkpoints, addCheckpointGates, update, dispose,
    get flash() { return flash; }, terrainHeight, nearestTrack,
  };
}
