// APEX VELOCITY — Procedural vehicle modelling.
// Builds sculpted, template-specific cars entirely in code: lofted body shells, glass canopies,
// aero parts, light signatures, merged-spoke wheels and PBR materials (paint, carbon, chrome,
// rubber, glass). Every vehicle has its own blueprint & dimensions.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Shared textures / materials
// ---------------------------------------------------------------------------
let carbonTexture = null;
export function getCarbonTexture() {
  if (carbonTexture) return carbonTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#17191d';
  ctx.fillRect(0, 0, 64, 64);
  // 2x2 twill weave
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const dark = ((x + y) % 4) < 2;
      const gx = x * 8, gy = y * 8;
      const grad = ctx.createLinearGradient(gx, gy, gx + 8, gy + 8);
      if (dark) { grad.addColorStop(0, '#2d3138'); grad.addColorStop(1, '#0d0f12'); }
      else { grad.addColorStop(0, '#15171b'); grad.addColorStop(1, '#3a3f47'); }
      ctx.fillStyle = grad;
      ctx.fillRect(gx, gy, 8, 8);
      ctx.fillStyle = dark ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(gx + 1, gy + 3, 6, 1);
      ctx.fillRect(gx + 3, gy + 1, 1, 6);
    }
  }
  carbonTexture = new THREE.CanvasTexture(c);
  carbonTexture.wrapS = carbonTexture.wrapT = THREE.RepeatWrapping;
  carbonTexture.repeat.set(3, 3);
  carbonTexture.anisotropy = 4;
  carbonTexture.colorSpace = THREE.SRGBColorSpace;
  return carbonTexture;
}

const FINISH_PARAMS = {
  gloss: { roughness: 0.16, metalness: 0.4, clearcoat: 1.0, clearcoatRoughness: 0.03, env: 1.3 },
  metallic: { roughness: 0.28, metalness: 0.82, clearcoat: 0.9, clearcoatRoughness: 0.06, env: 1.45 },
  matte: { roughness: 0.72, metalness: 0.22, clearcoat: 0.0, clearcoatRoughness: 0.6, env: 0.95 },
  chrome: { roughness: 0.05, metalness: 1.0, clearcoat: 0.7, clearcoatRoughness: 0.02, env: 1.85 },
  carbon: { roughness: 0.34, metalness: 0.55, clearcoat: 0.9, clearcoatRoughness: 0.08, env: 1.35, carbon: true },
};

const shared = {};
function initShared() {
  if (shared.inited) return;
  shared.inited = true;
  shared.glass = new THREE.MeshPhysicalMaterial({
    color: 0x0a1018, metalness: 0.85, roughness: 0.045, transparent: true, opacity: 0.9,
    clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 2.0, side: THREE.FrontSide,
  });
  shared.trim = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.55, metalness: 0.3 });
  shared.carbon = new THREE.MeshPhysicalMaterial({
    color: 0x6a7078, map: getCarbonTexture(), metalness: 0.5, roughness: 0.34, clearcoat: 0.85,
    clearcoatRoughness: 0.1, envMapIntensity: 1.3,
  });
  shared.tire = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.93, metalness: 0.0 });
  shared.disc = new THREE.MeshStandardMaterial({ color: 0x8a8f98, roughness: 0.35, metalness: 0.95 });
  shared.chrome = new THREE.MeshStandardMaterial({ color: 0xd9dee6, roughness: 0.08, metalness: 1.0, envMapIntensity: 1.6 });
  shared.darkMetal = new THREE.MeshStandardMaterial({ color: 0x2b2e34, roughness: 0.28, metalness: 0.95, envMapIntensity: 1.2 });
  shared.interior = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.8, metalness: 0.1 });
  shared.headlight = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xd8f0ff, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.2 });
  shared.wheelGeos = new Map();
  shared.plate = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.5, metalness: 0.1 });
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function interpCtrl(ctrl, t) {
  if (t <= ctrl[0][0]) return ctrl[0][1];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const a = ctrl[i], b = ctrl[i + 1];
    if (t <= b[0]) {
      const k = smoothstep(a[0], b[0], t);
      return a[1] + (b[1] - a[1]) * k;
    }
  }
  return ctrl[ctrl.length - 1][1];
}

const TEMPLATES = {
  hyper: {
    deck: [[0, 0.71], [0.07, 0.78], [0.2, 0.79], [0.36, 0.77], [0.5, 0.72], [0.63, 0.66], [0.76, 0.58], [0.88, 0.49], [1, 0.4]],
    cabin: [0.245, 0.705], noseTaper: 0.135, tailTaper: 0.04, waist: 0.02, fender: 0.034, roofWidth: 0.6,
  },
  super: {
    deck: [[0, 0.69], [0.1, 0.76], [0.26, 0.775], [0.44, 0.745], [0.58, 0.675], [0.74, 0.575], [0.88, 0.47], [1, 0.39]],
    cabin: [0.25, 0.72], noseTaper: 0.12, tailTaper: 0.045, waist: 0.03, fender: 0.036, roofWidth: 0.62,
  },
  sports: {
    deck: [[0, 0.68], [0.12, 0.73], [0.28, 0.76], [0.45, 0.75], [0.6, 0.7], [0.74, 0.63], [0.88, 0.53], [1, 0.43]],
    cabin: [0.335, 0.755], noseTaper: 0.1, tailTaper: 0.05, waist: 0.055, fender: 0.03, roofWidth: 0.64,
  },
  sedan: {
    deck: [[0, 0.65], [0.08, 0.71], [0.24, 0.73], [0.45, 0.73], [0.62, 0.71], [0.78, 0.66], [0.9, 0.58], [1, 0.48]],
    cabin: [0.275, 0.8], noseTaper: 0.065, tailTaper: 0.035, waist: 0.018, fender: 0.016, roofWidth: 0.68,
  },
  prototype: {
    deck: [[0, 0.7], [0.1, 0.77], [0.28, 0.785], [0.46, 0.75], [0.6, 0.66], [0.76, 0.54], [0.9, 0.43], [1, 0.36]],
    cabin: [0.235, 0.695], noseTaper: 0.15, tailTaper: 0.03, waist: 0.005, fender: 0.026, roofWidth: 0.58,
  },
};

function bodyFunctions(vehicle) {
  const { dims, body } = vehicle.specs;
  const H = dims.height, L = dims.length, W = dims.width, WB = dims.wheelbase;
  const tpl = TEMPLATES[body.template] || TEMPLATES.sports;
  const halfW = W / 2;
  const tF = (WB / 2 + L / 2) / L, tR = (-WB / 2 + L / 2) / L;
  const deckY = (t) => H * interpCtrl(tpl.deck, Math.max(0, Math.min(1, t)));
  const plan = (t) => {
    const tt = Math.max(0, Math.min(1, t));
    let p = 1;
    p -= tpl.noseTaper * Math.pow(smoothstep(0.8, 1.0, tt), 1.2);
    p -= tpl.tailTaper * Math.pow(1 - smoothstep(0.0, 0.085, tt), 1.2);
    p -= tpl.waist * Math.exp(-Math.pow((tt - 0.5) / 0.13, 2));
    p += tpl.fender * (Math.exp(-Math.pow((tt - tF) / 0.05, 2)) + Math.exp(-Math.pow((tt - tR) / 0.052, 2)));
    return p;
  };
  const widthAt = (t) => halfW * plan(t);
  const bottomAt = (t) => H * 0.125 + 0.04 * smoothstep(0.82, 1, t) + 0.035 * (1 - smoothstep(0, 0.16, t));
  const crownAt = (t) => H * (0.045 - 0.018 * smoothstep(0.7, 1, t));
  const zAt = (t) => -L / 2 + t * L;
  const cabinT = tpl.cabin;
  const cabinPeak = body.cabinPeak || 0.52;
  const deckPeak = deckY(cabinT[0] + (cabinT[1] - cabinT[0]) * cabinPeak);
  const hFactor = Math.max(0.78, Math.min(1.02, (body.cabinHeight || 0.5) / 0.52));
  const cabinMaxH = Math.max(0.24, (H - deckPeak - 0.015) * hFactor);
  return { H, L, W, WB, halfW, tF, tR, tpl, deckY, plan, widthAt, bottomAt, crownAt, zAt, cabinT, cabinPeak, cabinMaxH };
}

function bodyRing(bf, t) {
  const w = bf.widthAt(t), yb = bf.bottomAt(t), ys = bf.deckY(t), cr = bf.crownAt(t);
  const hgt = ys - yb;
  const right = [
    [0, ys + cr],
    [w * 0.36, ys + cr * 0.86],
    [w * 0.7, ys + cr * 0.45],
    [w * 0.93, ys - 0.015],
    [w, yb + hgt * 0.62],
    [w * 0.985, yb + hgt * 0.3],
    [w * 0.86, yb],
    [0, yb - 0.012],
  ];
  // Full closed loop clockwise: top center -> right side -> bottom -> left side -> back to top
  const pts = [];
  for (let i = 0; i < right.length; i++) pts.push([right[i][0], right[i][1]]);
  for (let i = right.length - 2; i >= 1; i--) pts.push([-right[i][0], right[i][1]]);
  return pts; // 14 points
}

function buildBodyGeometry(vehicle, bf) {
  const S = 26;
  const K = 14;
  const positions = [], uvs = [], indices = [];
  for (let s = 0; s <= S; s++) {
    const t = s / S;
    const ring = bodyRing(bf, t);
    const z = bf.zAt(t);
    for (let k = 0; k < K; k++) {
      positions.push(ring[k][0], ring[k][1], z);
      uvs.push(k / K * 2, t * 6);
    }
  }
  for (let s = 0; s < S; s++) {
    for (let k = 0; k < K; k++) {
      const a = s * K + k, b = s * K + (k + 1) % K, c = (s + 1) * K + k, d = (s + 1) * K + (k + 1) % K;
      // winding: outward normals. Ring runs clockwise seen from front (+Z looking -Z)? verify via normals later.
      indices.push(a, c, b, b, c, d);
    }
  }
  // End caps (rear & front) with fan
  const addCap = (s, flip) => {
    const ring = bodyRing(bf, s / S);
    const z = bf.zAt(s / S);
    let cy = 0; for (const p of ring) cy += p[1]; cy /= ring.length;
    const centerIdx = positions.length / 3;
    positions.push(0, cy, z); uvs.push(0.5, 0.5);
    const base = s * K;
    for (let k = 0; k < K; k++) {
      const k2 = (k + 1) % K;
      if (flip) indices.push(centerIdx, base + k, base + k2);
      else indices.push(centerIdx, base + k2, base + k);
    }
  };
  addCap(0, false);
  addCap(S, true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  // Ensure outward facing normals: use geometry check orientation via signed volume; flip if needed.
  geo.computeVertexNormals();
  fixWinding(geo);
  geo.computeVertexNormals();
  return geo;
}

// Flip triangle winding if signed volume is negative (normals pointing inward).
function fixWinding(geo) {
  const pos = geo.attributes.position;
  const idx = geo.index;
  // signed volume relative to centroid
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < pos.count; i++) { cx += pos.getX(i); cy += pos.getY(i); cz += pos.getZ(i); }
  cx /= pos.count; cy /= pos.count; cz /= pos.count;
  let vol = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(pos, idx.getX(i)).sub({ x: cx, y: cy, z: cz });
    b.fromBufferAttribute(pos, idx.getX(i + 1)).sub({ x: cx, y: cy, z: cz });
    c.fromBufferAttribute(pos, idx.getX(i + 2)).sub({ x: cx, y: cy, z: cz });
    t1.subVectors(b, a); t2.subVectors(c, a); n.crossVectors(t1, t2);
    vol += a.dot(n);
  }
  if (vol < 0) {
    const arr = idx.array;
    for (let i = 0; i < arr.length; i += 3) { const tmp = arr[i + 1]; arr[i + 1] = arr[i + 2]; arr[i + 2] = tmp; }
    idx.needsUpdate = true;
  }
}

function canopyRing(bf, vehicle, u) {
  const t = bf.cabinT[0] + (bf.cabinT[1] - bf.cabinT[0]) * u;
  const peak = bf.cabinPeak;
  let hf;
  if (u < peak) hf = Math.pow(smoothstep(0, 1, u / peak), 0.82);
  else hf = Math.pow(smoothstep(0, 1, (1 - u) / (1 - peak)), 0.82);
  const h = bf.cabinMaxH * hf;
  const deck = bf.deckY(t);
  const baseY = deck - 0.02;
  const wBody = bf.widthAt(t);
  const inset = (vehicle.specs.body.cabinInset || 0.2) * bf.halfW;
  const wb = Math.max(0.28, wBody - inset) * (0.86 + 0.14 * Math.sqrt(hf));
  const wr = wb * bf.tpl.roofWidth;
  return {
    y: baseY, h, z: bf.zAt(t),
    pts: [
      [-wb * 0.95, baseY], [-wb * 0.99, baseY + h * 0.4], [-wr * 1.06, baseY + h * 0.82],
      [-wr * 0.64, baseY + h * 0.975], [0, baseY + h],
      [wr * 0.64, baseY + h * 0.975], [wr * 1.06, baseY + h * 0.82],
      [wb * 0.99, baseY + h * 0.4], [wb * 0.95, baseY],
    ],
    wb, wr,
  };
}

function buildCanopyGeometry(vehicle, bf, { roofOnly = false } = {}) {
  const S = 18;
  const K = 9;
  const positions = [], uvs = [], indices = [];
  const roofFaces = new Set([3, 4]); // faces between points 3-4 and 4-5 (top strips)
  for (let s = 0; s <= S; s++) {
    const u = s / S;
    const ring = canopyRing(bf, vehicle, u);
    for (let k = 0; k < K; k++) {
      let x = ring.pts[k][0], y = ring.pts[k][1];
      if (roofOnly) { x *= (1.0 + 0.012); y += 0.008; }
      positions.push(x, y, ring.z);
      uvs.push(k / (K - 1), u * 2);
    }
  }
  for (let s = 0; s < S; s++) {
    for (let k = 0; k < K - 1; k++) {
      const isRoof = roofFaces.has(k);
      if (roofOnly ? !isRoof : isRoof) continue;
      const a = s * K + k, b = s * K + k + 1, c = (s + 1) * K + k, d = (s + 1) * K + k + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Wheel geometry (cached)
// ---------------------------------------------------------------------------
function getWheelGeos(R, W) {
  const key = `${R.toFixed(3)}|${W.toFixed(3)}`;
  if (shared.wheelGeos.has(key)) return shared.wheelGeos.get(key);
  // Tire
  const tire = new THREE.CylinderGeometry(R, R, W, 28, 1, false);
  tire.rotateZ(Math.PI / 2);
  // Slightly rounded shoulders via torus rings (merged into tire geometry)
  const shoulder1 = new THREE.TorusGeometry(R * 0.93, R * 0.075, 6, 24); shoulder1.rotateY(Math.PI / 2); shoulder1.translate(W / 2 - R * 0.06, 0, 0);
  const shoulder2 = shoulder1.clone(); shoulder2.translate(-(W - R * 0.12), 0, 0);
  const mergedTire = mergeGeometries([tire, shoulder1, shoulder2], false);
  // Rim: barrel + lip + hub + spokes (5 double spokes)
  const parts = [];
  const barrel = new THREE.CylinderGeometry(R * 0.7, R * 0.7, W * 0.82, 24, 1, true); barrel.rotateZ(Math.PI / 2); parts.push(barrel);
  const lipO = new THREE.TorusGeometry(R * 0.665, R * 0.045, 8, 26); lipO.rotateY(Math.PI / 2); lipO.translate(W * 0.43, 0, 0); parts.push(lipO);
  const lipI = lipO.clone(); lipI.translate(-W * 0.86, 0, 0); parts.push(lipI);
  const hub = new THREE.CylinderGeometry(R * 0.17, R * 0.17, W * 0.6, 14); hub.rotateZ(Math.PI / 2); parts.push(hub);
  const centerCap = new THREE.CylinderGeometry(R * 0.09, R * 0.09, W * 0.68, 10); centerCap.rotateZ(Math.PI / 2); parts.push(centerCap);
  const spokeLen = R * 0.59;
  for (let i = 0; i < 5; i++) {
    for (const off of [-0.115, 0.115]) {
      const ang = (i / 5) * Math.PI * 2 + off;
      const spoke = new THREE.BoxGeometry(W * 0.5, 0.052, spokeLen);
      // Box long axis is Z; move it out along Z then rotate around X
      spoke.translate(0, 0, R * 0.43);
      spoke.rotateX(ang);
      parts.push(spoke);
    }
  }
  const rim = mergeGeometries(parts, false);
  // Brake disc
  const disc = new THREE.CylinderGeometry(R * 0.52, R * 0.52, 0.035, 22);
  disc.rotateZ(Math.PI / 2);
  const geos = { tire: mergedTire, rim, disc };
  shared.wheelGeos.set(key, geos);
  return geos;
}

// ---------------------------------------------------------------------------
// Material factories
// ---------------------------------------------------------------------------
function makePaintMaterial(color, finishId) {
  const f = FINISH_PARAMS[finishId] || FINISH_PARAMS.metallic;
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color), metalness: f.metalness, roughness: f.roughness,
    clearcoat: f.clearcoat, clearcoatRoughness: f.clearcoatRoughness, envMapIntensity: f.env,
  });
  if (f.carbon) {
    mat.map = getCarbonTexture();
    mat.color = new THREE.Color(color).lerp(new THREE.Color(0x2a2d33), 0.55);
  }
  return mat;
}
function makeAccentMaterial(color) {
  return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color), metalness: 0.6, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.08, envMapIntensity: 1.3 });
}
function makeEmissiveMaterial(color, intensity = 2.0) {
  return new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(color), emissiveIntensity: intensity, roughness: 0.25, metalness: 0.1 });
}

// ---------------------------------------------------------------------------
// Main car builder
// ---------------------------------------------------------------------------
export function buildCarVisual(vehicle, customization = {}, opts = {}) {
  initShared();
  const bf = bodyFunctions(vehicle);
  const paintColor = customization.paint || vehicle.paint;
  const finishId = customization.finish || 'metallic';
  const rimColor = customization.rimColor || '#c0c7d0';
  const caliperColor = customization.caliperColor || '#ff3b30';
  const stripesOn = customization.stripes != null ? !!customization.stripes : !!vehicle.specs.body.accentStripes;
  const bodyCfg = vehicle.specs.body;

  const group = new THREE.Group();
  group.name = 'car';
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'bodyGroup';
  group.add(bodyGroup);

  const paintMat = makePaintMaterial(paintColor, finishId);
  const paintLum = new THREE.Color(paintColor).getHSL({ h: 0, s: 0, l: 0 }).l;
  const stripeColor = customization.stripeColor || (paintLum > 0.55 ? '#111318' : '#f5f6f8');
  const accentMat = makeAccentMaterial(stripeColor);
  const accentColor = vehicle.accent || '#f8f9fa';
  const trimMat = shared.trim;
  const carbonMat = shared.carbon;
  const glassMat = shared.glass;
  const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(rimColor), metalness: 1.0, roughness: 0.22, envMapIntensity: 1.5 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(caliperColor), metalness: 0.4, roughness: 0.35, envMapIntensity: 1.0 });
  const headMat = makeEmissiveMaterial(0xd8f0ff, 2.0);
  const tailMat = makeEmissiveMaterial(0xff1a1a, 1.7);
  const reverseMat = makeEmissiveMaterial(0xffffff, 0.25);
  const ownedMaterials = [paintMat, accentMat, rimMat, caliperMat, headMat, tailMat, reverseMat];

  const addMesh = (geo, mat, parent = bodyGroup, name = '') => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = opts.shadows !== false;
    mesh.receiveShadow = false;
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
  };
  const tagDetail = (obj) => { obj.traverse((o) => { if (o.isMesh && !o.name) o.name = 'detail_part'; else if (o.isMesh && !o.name.startsWith('detail_')) o.name = 'detail_' + o.name; }); return obj; };

  // ---- Body hull ------------------------------------------------------------------
  const bodyGeo = buildBodyGeometry(vehicle, bf);
  const bodyMesh = addMesh(bodyGeo, paintMat, bodyGroup, 'body');
  const detailGroup = new THREE.Group();
  detailGroup.name = 'details';
  bodyGroup.add(detailGroup);

  // ---- Canopy ---------------------------------------------------------------------
  let canopyGlass, canopyRoof;
  const roofStyle = bodyCfg.roof || 'coupe';
  if (roofStyle === 'bubble') {
    canopyGlass = addMesh(buildCanopyGeometry(vehicle, bf, {}), glassMat, bodyGroup, 'canopy_glass');
    // subtle body-coloured frame along the canopy base
  } else {
    canopyGlass = addMesh(buildCanopyGeometry(vehicle, bf, {}), glassMat, bodyGroup, 'canopy_glass');
    canopyRoof = addMesh(buildCanopyGeometry(vehicle, bf, { roofOnly: true }), bodyCfg.carbon ? carbonMat : paintMat, bodyGroup, 'canopy_roof');
  }
  // Interior silhouette (seats / roll bar) visible through the glass
  {
    const seatGeo = new THREE.BoxGeometry(bf.W * 0.34, bf.cabinMaxH * 0.5, bf.L * 0.16);
    const seat = addMesh(seatGeo, shared.interior, bodyGroup, 'detail_interior');
    const tMid = (bf.cabinT[0] + bf.cabinT[1]) * 0.5 + 0.01;
    seat.position.set(0, bf.deckY(tMid) + bf.cabinMaxH * 0.22, bf.zAt(tMid) - bf.L * 0.03);
    const wheelGeo = new THREE.TorusGeometry(bf.W * 0.085, 0.022, 6, 14);
    const steering = addMesh(wheelGeo, shared.interior, bodyGroup, 'detail_steering');
    steering.rotation.x = -0.35;
    steering.position.set(bf.W * 0.22, bf.deckY(tMid) + bf.cabinMaxH * 0.42, bf.zAt(tMid) + bf.L * 0.085);
  }

  // ---- Nose & tail details ---------------------------------------------------------
  const noseT = 0.965, noseDeck = bf.deckY(1);
  // Front splitter
  {
    const splitter = addMesh(new THREE.BoxGeometry(bf.W * 0.86, 0.045, 0.42), carbonMat, detailGroup, 'detail_splitter');
    splitter.position.set(0, bf.bottomAt(0.97) - 0.005, bf.L / 2 - 0.1);
    if (bodyCfg.template === 'hyper' || bodyCfg.template === 'prototype' || bodyCfg.template === 'super') {
      for (const s of [-1, 1]) {
        const canard = addMesh(new THREE.BoxGeometry(bf.W * 0.14, 0.02, 0.24), carbonMat, detailGroup, 'detail_canard');
        canard.position.set(s * bf.W * 0.43, bf.bottomAt(0.9) + 0.13, bf.L / 2 - 0.32);
        canard.rotation.z = -s * 0.25; canard.rotation.y = s * 0.25;
      }
    }
  }
  // Grille / front intake
  {
    const wNose = bf.widthAt(0.985);
    const grille = addMesh(new THREE.BoxGeometry(wNose * 1.05, bf.H * 0.085, 0.06), trimMat, detailGroup, 'detail_grille');
    grille.position.set(0, bf.bottomAt(0.96) + bf.H * 0.135, bf.L / 2 - 0.035);
    if (bodyCfg.template === 'sedan') {
      const frame = addMesh(new THREE.BoxGeometry(wNose * 1.22, bf.H * 0.115, 0.04), bodyCfg.chromeTrim ? shared.chrome : paintMat, detailGroup, 'detail_grille_frame');
      frame.position.set(0, bf.bottomAt(0.96) + bf.H * 0.135, bf.L / 2 - 0.06);
      grille.position.z = bf.L / 2 - 0.02;
    }
  }
  // Side skirts
  {
    const len = bf.WB * 0.6;
    for (const s of [-1, 1]) {
      const skirt = addMesh(new THREE.BoxGeometry(0.07, 0.09, len), carbonMat, detailGroup, 'detail_skirt');
      skirt.position.set(s * (bf.W / 2 * 0.985), bf.bottomAt(0.5) - 0.015, 0);
    }
  }
  // Front fender vents / side intakes
  if (bodyCfg.sideIntakes || ['hyper', 'super', 'prototype'].includes(bodyCfg.template)) {
    for (const s of [-1, 1]) {
      const t = bodyCfg.template === 'sports' ? 0.72 : 0.35;
      const intake = addMesh(new THREE.BoxGeometry(0.055, bf.H * 0.135, bf.L * 0.14), trimMat, detailGroup, 'detail_intake');
      intake.position.set(s * (bf.widthAt(t) + 0.005), bf.H * 0.43, bf.zAt(t) - bf.L * 0.03);
      intake.rotation.y = s * 0.12;
      const blade = addMesh(new THREE.BoxGeometry(0.06, 0.022, bf.L * 0.15), bodyCfg.carbon ? carbonMat : paintMat, detailGroup, 'detail_intake_blade');
      blade.position.set(s * (bf.widthAt(t) + 0.012), bf.H * 0.38, bf.zAt(t) - bf.L * 0.03);
    }
  }
  // Hood vents
  if (bodyCfg.hoodVents) {
    const n = Math.min(4, bodyCfg.hoodVents);
    for (let i = 0; i < n; i++) {
      const t = 0.795 + (i % 2) * 0.055;
      const side = i < 2 ? 1 : -1;
      const vent = addMesh(new THREE.BoxGeometry(bf.W * 0.11, 0.016, 0.2), trimMat, detailGroup, 'detail_vent');
      vent.position.set((i % 2 === 0 ? -1 : 1) * (i < 2 ? bf.W * 0.2 : bf.W * 0.24) * side, bf.deckY(t) + bf.crownAt(t) * 0.6 + 0.005, bf.zAt(t));
      vent.rotation.x = Math.atan2(bf.deckY(t - 0.03) - bf.deckY(t + 0.03), bf.L * 0.06);
    }
  }
  // Rear diffuser + fins
  {
    const wRear = bf.widthAt(0.02);
    const diff = addMesh(new THREE.BoxGeometry(wRear * 1.25, 0.075, 0.3), carbonMat, detailGroup, 'detail_diffuser');
    diff.position.set(0, bf.bottomAt(0.02) + 0.07, -bf.L / 2 + 0.02);
    for (let i = -2; i <= 2; i++) {
      const fin = addMesh(new THREE.BoxGeometry(0.025, 0.11, 0.32), carbonMat, detailGroup, 'detail_fin');
      fin.position.set(i * wRear * 0.24, bf.bottomAt(0.02) + 0.055, -bf.L / 2 + 0.03);
    }
  }
  // Exhaust tips
  {
    const count = bodyCfg.template === 'sedan' ? 4 : (bodyCfg.template === 'hyper' || bodyCfg.template === 'prototype' ? 2 : 2);
    const xs = count === 4 ? [-0.52, -0.38, 0.38, 0.52] : [-0.3, 0.3];
    for (const x of xs) {
      const ex = addMesh(new THREE.CylinderGeometry(0.048, 0.052, 0.17, 12), shared.chrome, detailGroup, 'detail_exhaust');
      ex.rotation.x = Math.PI / 2;
      ex.position.set(x, bf.bottomAt(0.02) + 0.1, -bf.L / 2 - 0.035);
    }
  }
  // Mirrors
  {
    const tM = bf.cabinT[1] - 0.045;
    const yM = bf.deckY(tM) + bf.cabinMaxH * 0.3;
    for (const s of [-1, 1]) {
      const stalk = addMesh(new THREE.BoxGeometry(0.14, 0.022, 0.03), trimMat, detailGroup, 'detail_mirror_stalk');
      stalk.position.set(s * (bf.widthAt(tM) * 0.88), yM, bf.zAt(tM));
      const cap = addMesh(new THREE.BoxGeometry(0.16, 0.075, 0.1), bodyCfg.carbon ? carbonMat : paintMat, detailGroup, 'detail_mirror');
      cap.position.set(s * (bf.widthAt(tM) * 0.88 + s * 0.085), yM + 0.03, bf.zAt(tM));
    }
  }
  // Door handle accents & sedan pillars (visual detail)
  if (bodyCfg.template === 'sedan') {
    for (const s of [-1, 1]) {
      for (const tD of [0.47, 0.62]) {
        const handle = addMesh(new THREE.BoxGeometry(0.025, 0.022, 0.16), shared.chrome, detailGroup, 'detail_handle');
        handle.position.set(s * (bf.widthAt(tD) + 0.005), bf.deckY(tD) - 0.13, bf.zAt(tD));
      }
    }
  }
  // License plate
  {
    const plate = addMesh(new THREE.BoxGeometry(0.46, 0.11, 0.02), shared.plate, detailGroup, 'detail_plate');
    plate.position.set(0, bf.bottomAt(0.03) + 0.2, -bf.L / 2 - 0.012);
    const rearBar = addMesh(new THREE.BoxGeometry(bf.widthAt(0.03) * 1.35, 0.03, 0.05), trimMat, detailGroup, 'detail_rearbar');
    rearBar.position.set(0, bf.bottomAt(0.03) + 0.18, -bf.L / 2 - 0.04);
  }

  // ---- Wings ----------------------------------------------------------------------
  const wingMat = bodyCfg.carbon ? carbonMat : paintMat;
  const wingStyle = bodyCfg.wing || 'lip';
  const rearDeckY = bf.deckY(0.08);
  if (wingStyle === 'ducktail') {
    const lip = addMesh(new THREE.BoxGeometry(bf.widthAt(0.05) * 1.62, 0.035, 0.2), wingMat, detailGroup, 'detail_wing');
    lip.position.set(0, rearDeckY + 0.035, -bf.L / 2 + 0.12);
    lip.rotation.x = 0.2;
  } else if (wingStyle === 'lip') {
    const lip = addMesh(new THREE.BoxGeometry(bf.widthAt(0.04) * 1.66, 0.04, 0.24), carbonMat, detailGroup, 'detail_wing');
    lip.position.set(0, rearDeckY + 0.06, -bf.L / 2 + 0.16);
    lip.rotation.x = 0.17;
    for (const s of [-1, 1]) {
      const ep = addMesh(new THREE.BoxGeometry(0.028, 0.09, 0.26), carbonMat, detailGroup, 'detail_wing_endplate');
      ep.position.set(s * bf.widthAt(0.04) * 0.83, rearDeckY + 0.06, -bf.L / 2 + 0.16);
      ep.rotation.x = 0.17;
    }
  } else {
    // Pylon-mounted wings
    const cfg = {
      active: { width: 0.82, chord: 0.22, rise: 9, pylonH: 0.11, tilt: 0.14, pylons: [-0.3, 0.3] },
      gt: { width: 0.88, chord: 0.28, rise: 16, pylonH: 0.2, tilt: 0.16, pylons: [-0.42, 0.42] },
      swan: { width: 0.93, chord: 0.32, rise: 20, pylonH: 0.24, tilt: 0.18, pylons: [-0.48, 0.48], swan: true },
      endurance: { width: 0.88, chord: 0.37, rise: 22, pylonH: 0.27, tilt: 0.16, pylons: [-0.42, 0.42], swan: true },
    }[wingStyle] || { width: 0.85, chord: 0.24, rise: 12, pylonH: 0.15, tilt: 0.15, pylons: [-0.4, 0.4] };
    const wingY = bf.H + (cfg.rise / 100) * bf.H * 1.2;
    const wingZ = -bf.L / 2 + 0.13;
    const wingW = bf.W * cfg.width * 0.52;
    const plane = addMesh(new THREE.BoxGeometry(wingW * 2, 0.038, cfg.chord), carbonMat, detailGroup, 'detail_wing');
    plane.position.set(0, wingY, wingZ);
    plane.rotation.x = -cfg.tilt;
    // gurney flap
    const flap = addMesh(new THREE.BoxGeometry(wingW * 2, 0.055, 0.02), carbonMat, detailGroup, 'detail_wing_flap');
    flap.position.set(0, wingY + 0.035, wingZ - cfg.chord * 0.48);
    // endplates
    for (const s of [-1, 1]) {
      const ep = addMesh(new THREE.BoxGeometry(0.03, cfg.chord * 0.78, cfg.chord * 1.04), carbonMat, detailGroup, 'detail_wing_endplate');
      ep.position.set(s * wingW, wingY + 0.015, wingZ);
      ep.rotation.x = -cfg.tilt * 0.4;
    }
    // pylons
    for (const px of cfg.pylons) {
      if (cfg.swan) {
        const strut = addMesh(new THREE.BoxGeometry(0.045, cfg.pylonH + 0.13, 0.085), carbonMat, detailGroup, 'detail_pylon');
        strut.position.set(px * bf.W, wingY - 0.075, wingZ + 0.04);
        strut.rotation.x = -0.34;
        const strut2 = addMesh(new THREE.BoxGeometry(0.045, 0.15, 0.045), carbonMat, detailGroup, 'detail_pylon2');
        strut2.position.set(px * bf.W, wingY - 0.1, wingZ + cfg.chord * 0.42);
      } else {
        const strut = addMesh(new THREE.BoxGeometry(0.05, cfg.pylonH + 0.05, 0.12), carbonMat, detailGroup, 'detail_pylon');
        strut.position.set(px * bf.W, wingY - cfg.chord * 0.1 - 0.04, wingZ + 0.02);
        strut.rotation.x = -0.22;
      }
    }
    // Front lower winglets for swan-wing hypercars
    if (cfg.swan) {
      for (const s of [-1, 1]) {
        const endplateF = addMesh(new THREE.BoxGeometry(0.025, 0.14, 0.2), carbonMat, detailGroup, 'detail_front_winglet');
        endplateF.position.set(s * bf.W * 0.48, bf.bottomAt(0.94) + 0.08, bf.L / 2 - 0.2);
      }
    }
  }
  // Roof scoop
  if (bodyCfg.roofScoop) {
    const rs = addMesh(new THREE.BoxGeometry(bf.W * 0.14, 0.075, 0.34), carbonMat, detailGroup, 'detail_scoop');
    rs.position.set(0, bf.H + 0.005, bf.zAt(0.36));
    rs.rotation.x = 0.12;
    const inlet = addMesh(new THREE.BoxGeometry(bf.W * 0.1, 0.05, 0.035), trimMat, detailGroup, 'detail_scoop_inlet');
    inlet.position.set(0, bf.H + 0.018, bf.zAt(0.36) + 0.175);
  }
  // Prototype shark fin
  if (bodyCfg.roofFin) {
    const fin = addMesh(new THREE.BoxGeometry(0.035, bf.H * 0.22, bf.L * 0.3), carbonMat, detailGroup, 'detail_fin');
    fin.position.set(0, bf.H + bf.H * 0.055, bf.zAt(0.38));
    const finTip = addMesh(new THREE.BoxGeometry(0.035, 0.07, 0.025), accentMat, detailGroup, 'detail_fin_tip');
    finTip.position.set(0, bf.H + bf.H * 0.165, bf.zAt(0.38) - bf.L * 0.14);
  }

  // ---- Stripes --------------------------------------------------------------------
  const stripeGroup = new THREE.Group();
  stripeGroup.name = 'stripes';
  bodyGroup.add(stripeGroup);
  if (stripesOn) {
    // Hood stripes following the deck surface
    const buildStripe = (t0, t1, xOff, halfWStripe) => {
      const segs = 12, pos = [], idx = [];
      for (let i = 0; i <= segs; i++) {
        const t = t0 + (t1 - t0) * (i / segs);
        const w = bf.widthAt(t);
        const yBase = bf.deckY(t) + bf.crownAt(t) * Math.max(0, 1 - Math.pow(Math.abs(xOff) / (w * 0.75), 2)) + 0.006;
        const z = bf.zAt(t);
        pos.push(xOff - halfWStripe, yBase, z, xOff + halfWStripe, yBase, z);
      }
      for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      return geo;
    };
    for (const s of [-1, 1]) {
      const hood = new THREE.Mesh(buildStripe(bf.cabinT[1] - 0.02, 0.975, s * bf.W * 0.105, 0.085), accentMat);
      hood.name = 'detail_stripe'; stripeGroup.add(hood);
      const deckStripe = new THREE.Mesh(buildStripe(0.045, bf.cabinT[0] - 0.015, s * bf.W * 0.105, 0.085), accentMat);
      deckStripe.name = 'detail_stripe'; stripeGroup.add(deckStripe);
    }
    // Roof stripe
    const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(bf.W * 0.17, 0.012, bf.L * 0.135), accentMat);
    roofStripe.position.set(0, bf.H + 0.009, bf.zAt((bf.cabinT[0] + bf.cabinT[1]) * 0.5 - 0.015));
    roofStripe.name = 'detail_stripe'; stripeGroup.add(roofStripe);
    // Accent side blade
    for (const s of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.045, bf.L * 0.34), accentMat);
      blade.position.set(s * (bf.widthAt(0.5) + 0.004), bf.H * 0.27, bf.zAt(0.5));
      blade.name = 'detail_stripe'; stripeGroup.add(blade);
    }
  }

  // ---- Headlights & tail lights ---------------------------------------------------
  const headGroup = new THREE.Group(); headGroup.name = 'detail_headlights'; detailGroup.add(headGroup);
  {
    const tH = 0.925;
    const wH = bf.widthAt(tH);
    const yH = bf.deckY(tH) - 0.055;
    const zH = bf.zAt(tH) + 0.015;
    const style = bodyCfg.template;
    for (const s of [-1, 1]) {
      if (style === 'hyper' || style === 'prototype') {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(wH * 0.42, 0.038, 0.05), headMat);
        bar.position.set(s * wH * 0.58, yH, zH - 0.02); bar.rotation.y = -s * 0.42; bar.rotation.z = s * 0.1;
        headGroup.add(bar);
        const slit = new THREE.Mesh(new THREE.BoxGeometry(wH * 0.2, 0.022, 0.04), headMat);
        slit.position.set(s * wH * 0.44, yH - 0.075, zH + 0.01); slit.rotation.y = -s * 0.3;
        headGroup.add(slit);
      } else if (style === 'sedan') {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(wH * 0.34, 0.085, 0.07), headMat);
        lamp.position.set(s * wH * 0.62, yH + 0.005, zH - 0.045); lamp.rotation.y = -s * 0.4;
        headGroup.add(lamp);
        const drl = new THREE.Mesh(new THREE.BoxGeometry(wH * 0.3, 0.022, 0.04), headMat);
        drl.position.set(s * wH * 0.62, yH + 0.065, zH - 0.04); drl.rotation.y = -s * 0.4;
        headGroup.add(drl);
      } else {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(wH * 0.4, 0.06, 0.065), headMat);
        lamp.position.set(s * wH * 0.6, yH, zH - 0.03); lamp.rotation.y = -s * 0.42; lamp.rotation.x = 0.08;
        headGroup.add(lamp);
        const accent = new THREE.Mesh(new THREE.BoxGeometry(wH * 0.22, 0.018, 0.045), headMat);
        accent.position.set(s * wH * 0.5, yH - 0.06, zH); accent.rotation.y = -s * 0.32;
        headGroup.add(accent);
      }
    }
    // centre nose accent
    if (style === 'hyper') {
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.032, 0.04), accentMat);
      dot.position.set(0, yH - 0.03, bf.zAt(0.975)); headGroup.add(dot);
    }
  }
  const tailGroup = new THREE.Group(); tailGroup.name = 'detail_taillights'; detailGroup.add(tailGroup);
  const brakeMeshes = [];
  {
    const tT = 0.035;
    const wT = bf.widthAt(tT) * 1.4;
    const yT = bf.deckY(tT) - 0.055;
    const zT = bf.zAt(0) - 0.012;
    if (['hyper', 'super', 'prototype'].includes(bodyCfg.template)) {
      // full-width light bar
      const bar = new THREE.Mesh(new THREE.BoxGeometry(wT * 0.95, 0.042, 0.035), tailMat);
      bar.position.set(0, yT, zT); tailGroup.add(bar); brakeMeshes.push(bar);
      for (const s of [-1, 1]) {
        const block = new THREE.Mesh(new THREE.BoxGeometry(wT * 0.2, 0.085, 0.04), tailMat);
        block.position.set(s * wT * 0.37, yT, zT + 0.005); tailGroup.add(block); brakeMeshes.push(block);
      }
    } else {
      for (const s of [-1, 1]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(wT * 0.3, 0.085, 0.045), tailMat);
        lamp.position.set(s * wT * 0.37, yT, zT); tailGroup.add(lamp); brakeMeshes.push(lamp);
        const inner = new THREE.Mesh(new THREE.BoxGeometry(wT * 0.16, 0.03, 0.04), tailMat);
        inner.position.set(s * wT * 0.2, yT - 0.012, zT + 0.002); tailGroup.add(inner); brakeMeshes.push(inner);
      }
    }
    // reverse light
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.03), reverseMat);
    rev.position.set(0, bf.bottomAt(0.03) + 0.23, zT - 0.01); tailGroup.add(rev);
  }

  // ---- Wheels ---------------------------------------------------------------------
  const wheelGeos = getWheelGeos(vehicle.specs.dims.wheelR, vehicle.specs.dims.wheelW);
  const wheels = [];
  const wheelInfo = [];
  for (const specW of [{ z: bf.WB / 2, front: true }, { z: -bf.WB / 2, front: false }]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (vehicle.specs.dims.track / 2), vehicle.specs.dims.wheelR, specW.z);
      const spin = new THREE.Group();
      pivot.add(spin);
      const tire = new THREE.Mesh(wheelGeos.tire, shared.tire); tire.castShadow = opts.shadows !== false; tire.name = 'wheel_tire'; spin.add(tire);
      const rim = new THREE.Mesh(wheelGeos.rim, rimMat); rim.castShadow = false; rim.name = 'detail_rim'; spin.add(rim);
      const disc = new THREE.Mesh(wheelGeos.disc, shared.disc); disc.name = 'detail_brakedisc'; spin.add(disc);
      // caliper does not rotate
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.075, vehicle.specs.dims.wheelR * 0.42, vehicle.specs.dims.wheelR * 0.24), caliperMat);
      caliper.position.set(0, vehicle.specs.dims.wheelR * 0.3, (specW.front ? -1 : 1) * vehicle.specs.dims.wheelR * 0.3);
      caliper.rotation.x = (specW.front ? -1 : 1) * 0.65;
      caliper.name = 'detail_caliper';
      pivot.add(caliper);
      // arch shadow disc for depth (dark disc behind wheel inside body)
      const well = new THREE.Mesh(new THREE.CircleGeometry(vehicle.specs.dims.wheelR * 1.12, 20), new THREE.MeshBasicMaterial({ color: 0x050607 }));
      well.position.set(-side * (vehicle.specs.dims.wheelW * 0.5 + 0.02), 0, 0);
      well.rotation.y = side * Math.PI / 2;
      well.name = 'detail_well';
      // Note: well sits slightly inside the wheel to give the impression of a wheel arch
      well.position.x = -side * 0.01;
      pivot.add(well);
      group.add(pivot);
      wheels.push({ pivot, spin, front: specW.front, side });
      wheelInfo.push({ pivot, spin, front: specW.front, side });
    }
  }

  // ensure every detail mesh is named so low LOD can drop it
  detailGroup.traverse((o) => { if (o.isMesh && !o.name) o.name = 'detail_part'; });

  group.userData = {
    vehicleId: vehicle.id, bodyMesh, detailGroup, wheels, wheelInfo, brakeMeshes, bodyGroup,
    paintMat, accentMat, rimMat, caliperMat, tailMat, headMat, reverseMat, headLightMeshes: headGroup,
    bf, baseBodyPositions: bodyGeo.attributes.position.array.slice(),
    ownedMaterials, headlightsOn: true, bodyGeo, LODParts: { detailGroup, tailGroup, headGroup, stripeGroup },
    deformCount: 0,
  };
  // store dims for camera/particles
  group.userData.dims = vehicle.specs.dims;
  return group;
}

/** Build a low-detail LOD version sharing geometry & materials with the high-res model. */
export function makeLowDetail(sourceGroup, level = 1) {
  const clone = sourceGroup.clone(true);
  const remove = [];
  clone.traverse((o) => {
    if (!o.isMesh) return;
    const n = o.name || '';
    if (level === 1) {
      if (n === 'detail_interior' || n === 'detail_steering' || n === 'detail_rim' || n === 'detail_brakedisc' || n === 'detail_caliper' || n === 'detail_well') remove.push(o);
    } else {
      if (n.startsWith('detail_') || n.startsWith('wheel_')) remove.push(o);
    }
  });
  for (const o of remove) o.parent?.remove(o);
  clone.userData = { ...sourceGroup.userData, lowDetail: level };
  return clone;
}

/** Wrap a car visual in THREE.LOD for AI cars. */
export function buildCarLOD(vehicle, customization, opts = {}) {
  const full = buildCarVisual(vehicle, customization, opts);
  const lod = new THREE.LOD();
  lod.addLevel(full, 0);
  lod.addLevel(makeLowDetail(full, 1), 52);
  lod.addLevel(makeLowDetail(full, 2), 110);
  lod.autoUpdate = true;
  lod.userData = { high: full, vehicleId: vehicle.id };
  return { lod, high: full };
}

/** Apply accumulated collision deformation to the body shell (player car). */
export function deformBody(highGroup, side, strength = 1, bodyZ = 0) {
  const ud = highGroup.userData;
  if (!ud || !ud.bodyMesh) return;
  if (ud.deformCount > 7) return;
  ud.deformCount++;
  const geo = ud.bodyMesh.geometry;
  const pos = geo.attributes.position;
  const bf = ud.bf;
  const maxDent = Math.min(0.085, 0.022 + strength * 0.012);
  const zTarget = bodyZ;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const x = pos.getX(i);
    if (Math.sign(x) !== side && Math.abs(x) > 0.15) continue;
    const zf = 1 - Math.min(1, Math.abs(z - zTarget) / 1.4);
    if (zf <= 0) continue;
    const xf = 1 - Math.min(1, Math.abs(x) / 0.6) * 0.6;
    const dent = maxDent * zf * zf * xf;
    pos.setX(i, x - side * dent);
    pos.setY(i, pos.getY(i) + dent * 0.28);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  // small panel misalignment
  ud.bodyMesh.rotation.z = Math.sin(ud.deformCount * 2.1) * 0.004 * ud.deformCount;
}

/** Dispose per-instance geometries and materials of a car visual. */
export function disposeCarVisual(group) {
  if (!group) return;
  const mats = new Set();
  group.traverse((o) => {
    if (o.isMesh) {
      if (o.geometry && o.userData.ownGeo) o.geometry.dispose();
      if (o.material && o.material.userData && o.material.userData.owned) mats.add(o.material);
    }
  });
  // Only dispose materials created per-car (paint/rim/caliper/emissive/accent/well)
  group.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const m = o.material;
    if (m === shared.glass || m === shared.trim || m === shared.carbon || m === shared.tire || m === shared.disc || m === shared.chrome || m === shared.darkMetal || m === shared.interior || m === shared.headlight || m === shared.plate) return;
    if (m.userData && m.userData.shared) return;
    // careful: clone shares materials; only dispose if flagged disposable
    if (m.userData && m.userData.disposable) m.dispose();
  });
}

export function setHeadlights(group, on) {
  const ud = group.userData;
  if (!ud || !ud.headMat) return;
  ud.headMat.emissiveIntensity = on ? 2.6 : 0.6;
  ud.headlightsOn = on;
}
export function setBrakeLights(group, braking) {
  const ud = group.userData;
  if (!ud || !ud.tailMat) return;
  ud.tailMat.emissiveIntensity = braking ? 4.5 : 1.6;
}

export { smoothstep, interpCtrl };
