// APEX VELOCITY — Sky, lighting presets, weather, and procedural IBL environment maps.
import * as THREE from 'three';

export const ENV_PRESETS = {
  city: {
    name: 'Meridian City', top: '#1d66c9', horizon: '#c2e4ff', bottom: '#75818d',
    sunDir: [-0.42, 0.6, 0.38], sunColor: '#fff1d6', sunIntensity: 3.0,
    hemiSky: '#bcd9ff', hemiGround: '#4e545e', hemiIntensity: 0.8,
    fogColor: '#b7d3ea', fogDensity: 0.00105, exposure: 1.02, envIntensity: 1.0,
    cloud: 0.36, cloudColor: '#ffffff', stars: 0, night: false,
    reflections: ['#ffe0b0', '#8fc7ff', '#ffffff', '#7d8ea3'], groundColor: '#565d67',
  },
  coast: {
    name: 'Azure Coast', top: '#25276e', horizon: '#ff9a66', bottom: '#3a2b58',
    sunDir: [-0.58, 0.13, 0.55], sunColor: '#ffd0a1', sunIntensity: 2.7,
    hemiSky: '#ffb88c', hemiGround: '#3a4068', hemiIntensity: 0.72,
    fogColor: '#f4ad86', fogDensity: 0.00125, exposure: 1.06, envIntensity: 1.05,
    cloud: 0.46, cloudColor: '#ffd7c2', stars: 0.05, night: false,
    reflections: ['#ff9966', '#ffd7b0', '#4a6bff', '#ff5e8a'], groundColor: '#3a4f78',
  },
  circuit: {
    name: 'Velocita Circuit', top: '#146bd6', horizon: '#cfeeff', bottom: '#7d8f79',
    sunDir: [0.34, 0.82, 0.24], sunColor: '#fff8e8', sunIntensity: 3.2,
    hemiSky: '#cfe6ff', hemiGround: '#5f6d52', hemiIntensity: 0.85,
    fogColor: '#c6e2f5', fogDensity: 0.00085, exposure: 1.0, envIntensity: 1.0,
    cloud: 0.3, cloudColor: '#ffffff', stars: 0, night: false,
    reflections: ['#ffffff', '#bfe3ff', '#ffe6b8'], groundColor: '#59744a',
  },
  alpine: {
    name: 'Alpine Pass', top: '#54657b', horizon: '#c6d2dd', bottom: '#7b8691',
    sunDir: [0.28, 0.72, 0.36], sunColor: '#eaf1f8', sunIntensity: 1.55,
    hemiSky: '#c8d7e6', hemiGround: '#6d7880', hemiIntensity: 1.05,
    fogColor: '#c8d4e0', fogDensity: 0.0021, exposure: 0.98, envIntensity: 0.88,
    cloud: 0.82, cloudColor: '#d9e2ea', stars: 0, night: false,
    reflections: ['#dfe8f0', '#ffffff', '#9fb4c8'], groundColor: '#707a84',
  },
  desert: {
    name: 'Red Mesa', top: '#3c5b9d', horizon: '#ffa466', bottom: '#5c3f34',
    sunDir: [-0.52, 0.24, 0.42], sunColor: '#ffb36b', sunIntensity: 2.9,
    hemiSky: '#ffc999', hemiGround: '#7a4a2a', hemiIntensity: 0.72,
    fogColor: '#efae78', fogDensity: 0.0015, exposure: 1.05, envIntensity: 1.0,
    cloud: 0.26, cloudColor: '#ffd2a8', stars: 0, night: false,
    reflections: ['#ffb36b', '#ffd9a8', '#6b8cff'], groundColor: '#8a5a34',
  },
  tokyo: {
    name: 'Neo Tokyo', top: '#02030c', horizon: '#0d1433', bottom: '#04050b',
    sunDir: [-0.3, 0.52, 0.42], sunColor: '#9fb8ff', sunIntensity: 0.6,
    hemiSky: '#33446f', hemiGround: '#130e1f', hemiIntensity: 0.62,
    fogColor: '#0b1024', fogDensity: 0.0022, exposure: 1.14, envIntensity: 1.12,
    cloud: 0.34, cloudColor: '#272b48', stars: 0.8, night: true,
    reflections: ['#ff2d7a', '#00e5ff', '#ffb703', '#7b2cff', '#ff5a1f', '#ffffff'], groundColor: '#0a0c13',
  },
  showroom: {
    name: 'Apex Garage', top: '#03050d', horizon: '#0f1830', bottom: '#020307',
    sunDir: [0.35, 0.72, 0.5], sunColor: '#cfe2ff', sunIntensity: 1.3,
    hemiSky: '#4d70aa', hemiGround: '#0a0d14', hemiIntensity: 0.65,
    fogColor: '#05070e', fogDensity: 0.0, exposure: 1.18, envIntensity: 1.25,
    cloud: 0, cloudColor: '#ffffff', stars: 0.35, night: true,
    reflections: ['#00e5ff', '#ff7a18', '#ff2d7a', '#ffffff', '#3a86ff', '#7bd389'], groundColor: '#07090f',
  },
};

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
function mixHex(a, b, t) {
  _c1.set(a); _c2.set(b); _c1.lerp(_c2, t); return '#' + _c1.getHexString();
}
function mixColor(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

/** Merge an environment preset with a weather condition. */
export function getEnvConfig(envId, weatherId = 'clear') {
  const base = { ...ENV_PRESETS[envId] || ENV_PRESETS.city };
  const cfg = { ...base, reflections: [...base.reflections] };
  cfg.wetness = 0;
  cfg.lightning = false;
  cfg.snow = false;
  cfg.rain = false;
  if (weatherId === 'overcast') {
    cfg.cloud = Math.max(cfg.cloud, 0.82);
    cfg.sunIntensity *= 0.55;
    cfg.hemiIntensity *= 1.05;
    cfg.top = mixHex(cfg.top, '#6f8194', 0.5);
    cfg.horizon = mixHex(cfg.horizon, '#c7d2dc', 0.55);
    cfg.fogColor = mixHex(cfg.fogColor, '#b5c3d1', 0.55);
    cfg.fogDensity *= 1.5;
    cfg.exposure *= 0.96;
    cfg.envIntensity *= 0.9;
    cfg.dayOvercast = !base.night;
  } else if (weatherId === 'rain') {
    cfg.cloud = 0.96; cfg.rain = true; cfg.wetness = 1;
    cfg.sunIntensity *= 0.32; cfg.hemiIntensity *= 0.92;
    cfg.top = mixHex(cfg.top, base.night ? '#050818' : '#3a4759', 0.7);
    cfg.horizon = mixHex(cfg.horizon, base.night ? '#0e1630' : '#8795a6', 0.75);
    cfg.fogColor = mixHex(cfg.fogColor, base.night ? '#0a0f20' : '#7c8a9b', 0.75);
    cfg.fogDensity *= 2.0;
    cfg.exposure *= 0.97;
    cfg.envIntensity *= 1.02;
  } else if (weatherId === 'storm') {
    cfg.cloud = 1.0; cfg.rain = true; cfg.wetness = 1; cfg.lightning = true;
    cfg.sunIntensity *= 0.18; cfg.hemiIntensity *= 0.78;
    cfg.top = mixHex(cfg.top, base.night ? '#02030c' : '#222b3a', 0.8);
    cfg.horizon = mixHex(cfg.horizon, base.night ? '#0a1024' : '#5d6b7d', 0.85);
    cfg.fogColor = mixHex(cfg.fogColor, base.night ? '#080c1a' : '#566273', 0.85);
    cfg.fogDensity *= 2.6;
    cfg.exposure *= 0.9;
  } else if (weatherId === 'snow') {
    cfg.cloud = 0.92; cfg.snow = true; cfg.wetness = 1;
    cfg.sunIntensity *= 0.5; cfg.hemiIntensity *= 1.18;
    cfg.top = mixHex(cfg.top, '#8a99aa', 0.8);
    cfg.horizon = mixHex(cfg.horizon, '#e2e9ef', 0.85);
    cfg.fogColor = mixHex(cfg.fogColor, '#d6e0e8', 0.85);
    cfg.fogDensity *= 2.2;
    cfg.exposure *= 1.02;
  } else if (weatherId === 'clear' && (envId === 'alpine' || envId === 'tokyo' || envId === 'city')) {
    if (envId === 'alpine') {
      cfg.sunIntensity = 2.7; cfg.cloud = 0.35; cfg.top = '#2b70c9'; cfg.horizon = '#d3ebff';
      cfg.fogColor = '#cfe3f2'; cfg.fogDensity = 0.0012; cfg.hemiIntensity = 0.85; cfg.exposure = 1.02;
    } else if (envId === 'tokyo') {
      cfg.cloud = 0.12; cfg.sunIntensity = 0.75; cfg.fogDensity = 0.0016;
    } else if (envId === 'city') {
      cfg.cloud = 0.28; cfg.sunIntensity = 3.2;
    }
  }
  cfg.weatherId = weatherId;
  cfg.envId = envId;
  return cfg;
}

// ---------------------------------------------------------------------------
// Sky dome shader
// ---------------------------------------------------------------------------
const SKY_VERT = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;
const SKY_FRAG = /* glsl */`
  varying vec3 vDir;
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 bottomColor;
  uniform vec3 sunColor;
  uniform vec3 sunDir;
  uniform vec3 cloudColor;
  uniform float cloudAmount;
  uniform float starAmount;
  uniform float time;
  uniform float sunPower;
  uniform float flash;

  float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise2(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.52;
    for (int i = 0; i < 4; i++) { v += a * noise2(p); p = p * 2.04 + vec2(11.3, 7.1); a *= 0.5; }
    return v;
  }
  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    float t = pow(clamp(h, 0.0, 1.0), 0.52);
    vec3 col = mix(horizonColor, topColor, t);
    col = mix(col, bottomColor, smoothstep(0.0, -0.35, h));
    // sun / moon disc + halo
    float sd = max(dot(dir, normalize(sunDir)), 0.0);
    float halo = pow(sd, 9.0) * 0.28 + pow(sd, 64.0) * 0.38;
    float disc = pow(sd, sunPower);
    col += sunColor * (halo + disc * 4.5);
    // horizon glow near sun
    col += sunColor * pow(sd, 3.0) * 0.12 * (1.0 - smoothstep(0.0, 0.5, abs(h)));
    // stars
    if (starAmount > 0.001 && h > 0.02) {
      vec2 sp = dir.xz / (abs(dir.y) + 0.35) * 64.0;
      vec2 cell = floor(sp);
      float rnd = hash21(cell);
      float star = step(0.9915, rnd) * (0.55 + 0.45 * sin(time * 1.8 + rnd * 60.0));
      float twinkle = smoothstep(0.15, 0.0, length(fract(sp) - 0.5));
      col += vec3(0.82, 0.9, 1.0) * star * twinkle * starAmount * 1.7 * smoothstep(0.02, 0.25, h);
    }
    // clouds
    if (cloudAmount > 0.01 && h > -0.02) {
      vec2 cuv = dir.xz / (abs(h) + 0.28) * 1.25 + vec2(time * 0.0045, time * 0.0018);
      float n = fbm(cuv) + 0.35 * fbm(cuv * 2.7 - vec2(time * 0.006, 0.0));
      float c = smoothstep(1.05 - cloudAmount * 0.95, 1.32 - cloudAmount * 0.55, n * 0.82);
      c *= smoothstep(-0.02, 0.16, h);
      vec3 lit = mix(cloudColor, sunColor, 0.35 * pow(sd, 2.5) + 0.12);
      lit *= 0.82 + 0.28 * n;
      col = mix(col, lit, clamp(c, 0.0, 0.92));
    }
    col += vec3(0.55, 0.65, 1.0) * flash;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSkyMaterial(cfg) {
  const sunDir = new THREE.Vector3(...cfg.sunDir).normalize();
  return new THREE.ShaderMaterial({
    uniforms: {
      topColor: { value: new THREE.Color(cfg.top) },
      horizonColor: { value: new THREE.Color(cfg.horizon) },
      bottomColor: { value: new THREE.Color(cfg.bottom) },
      sunColor: { value: new THREE.Color(cfg.sunColor) },
      sunDir: { value: sunDir },
      cloudColor: { value: new THREE.Color(cfg.cloudColor) },
      cloudAmount: { value: cfg.cloud },
      starAmount: { value: cfg.stars },
      time: { value: 0 },
      sunPower: { value: cfg.night ? 900 : 2600 },
      flash: { value: 0 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

export function buildSkyDome(cfg) {
  const mat = createSkyMaterial(cfg);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 20), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  mesh.name = 'sky';
  return mesh;
}

/**
 * Generate a procedural image-based lighting environment with PMREMGenerator.
 * Includes a gradient sky, sun disc and coloured studio/neon panels so metallic paint,
 * glass and wet asphalt pick up rich reflections.
 */
export function createEnvMap(renderer, cfg, resolution = 256) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const scene = new THREE.Scene();
  // Gradient sky sphere (unlit vertex-colour style shader)
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      topColor: { value: new THREE.Color(cfg.top) },
      horizonColor: { value: new THREE.Color(cfg.horizon) },
      bottomColor: { value: new THREE.Color(cfg.bottom) },
      sunColor: { value: new THREE.Color(cfg.sunColor) },
      sunDir: { value: new THREE.Vector3(...cfg.sunDir).normalize() },
      skyBoost: { value: cfg.night ? 1.5 : 1.15 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 topColor, horizonColor, bottomColor, sunColor, sunDir; uniform float skyBoost;
      void main(){ vec3 d = normalize(vDir); float h = d.y; vec3 c = mix(horizonColor, topColor, pow(clamp(h,0.0,1.0),0.5)); c = mix(c, bottomColor, smoothstep(0.0,-0.3,h));
        float sd = max(dot(d, normalize(sunDir)), 0.0); c += sunColor * (pow(sd, 12.0) * 1.6 + pow(sd, 220.0) * 12.0);
        gl_FragColor = vec4(c * skyBoost, 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 16), skyMat);
  scene.add(sky);
  // Ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.groundColor) }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -2.5; scene.add(ground);
  // Reflection cards (softboxes / neon panels around the horizon)
  const cols = cfg.reflections || ['#ffffff'];
  const cardGeo = new THREE.PlaneGeometry(10, 5);
  const cardCount = cfg.night ? 9 : 6;
  for (let i = 0; i < cardCount; i++) {
    const col = cols[i % cols.length];
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col), side: THREE.DoubleSide });
    if (!cfg.night) mat.color.multiplyScalar(0.75);
    const card = new THREE.Mesh(cardGeo, mat);
    const ang = (i / cardCount) * Math.PI * 2 + 0.4;
    const rad = 26 + (i % 3) * 5;
    const height = cfg.night ? 5 + (i % 4) * 3.2 : 11 + (i % 2) * 4;
    card.position.set(Math.cos(ang) * rad, height, Math.sin(ang) * rad);
    card.lookAt(0, 4, 0);
    const w = cfg.night ? 5 + (i % 3) * 2.5 : 9 + (i % 2) * 4;
    card.scale.set(w / 10, (cfg.night ? 11 + (i % 3) * 5 : 7) / 5, 1);
    scene.add(card);
  }
  const rt = pmrem.fromScene(scene, 0.035, 0.1, 200);
  // cleanup
  scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } });
  pmrem.dispose();
  return rt.texture;
}
