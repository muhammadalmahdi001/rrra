// Tyre spray, snow, desert dust and landing bursts behind the player's car.
import * as THREE from 'three';
import { QUALITY_PRESETS } from '../config.js';

const LOOKS = {
  water: { color: 0xbfd4e6, size: 0.55, alpha: 0.35, life: 0.6, lift: 2.2, gravity: 7, rate: 90 },
  snow: { color: 0xf4f8ff, size: 0.6, alpha: 0.55, life: 0.9, lift: 1.6, gravity: 3, rate: 70 },
  dust: { color: 0xc99a6b, size: 1.1, alpha: 0.3, life: 1.3, lift: 1.1, gravity: 0.4, rate: 45 },
};

/** Which spray a wheel throws, or null on dry tarmac. `surface` comes from car.wheels when present. */
export function surfaceLook(surface, env, weather) {
  if (surface === 'snow' || weather === 'snow') return 'snow';
  if (surface === 'water' || weather === 'rain' || weather === 'storm') return 'water';
  if (surface === 'dirt' || surface === 'sand' || env === 'desert') return 'dust';
  return null;
}

export class SprayPool {
  constructor(max) {
    this.max = max;
    this.next = 0;
    this.items = Array.from({ length: max }, () => ({ age: 1, life: 0, vx: 0, vy: 0, vz: 0 }));
    this.geo = new THREE.BufferGeometry();
    for (const [name, n] of [['position', 3], ['tint', 3], ['size', 1], ['alpha', 1]]) {
      this.geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage));
    }
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { scale: { value: 400 } },
      vertexShader: `
        attribute vec3 tint; attribute float size; attribute float alpha;
        uniform float scale; varying vec3 vTint; varying float vAlpha;
        void main() {
          vTint = tint; vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / max(1.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vTint; varying float vAlpha;
        void main() {
          float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vTint, a);
        }`,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this._color = new THREE.Color();
  }

  spawn(x, y, z, vx, vy, vz, look) {
    const i = this.next;
    this.next = (i + 1) % this.max;
    const p = this.items[i];
    Object.assign(p, { age: 0, life: look.life * (0.7 + Math.random() * 0.6), vx, vy, vz, gravity: look.gravity, peak: look.alpha, base: look.size });
    this.geo.attributes.position.setXYZ(i, x, y, z);
    this._color.set(look.color);
    this.geo.attributes.tint.setXYZ(i, this._color.r, this._color.g, this._color.b);
  }

  update(dt) {
    const { position, alpha, size } = this.geo.attributes;
    for (let i = 0; i < this.max; i++) {
      const p = this.items[i];
      if (p.age >= p.life) { alpha.setX(i, 0); continue; }
      p.age += dt;
      p.vy -= p.gravity * dt;
      position.setXYZ(i, position.getX(i) + p.vx * dt, position.getY(i) + p.vy * dt, position.getZ(i) + p.vz * dt);
      const t = Math.min(1, p.age / p.life);
      alpha.setX(i, p.peak * (1 - t));
      size.setX(i, p.base * (1 + t * 2));
    }
    for (const a of Object.values(this.geo.attributes)) a.needsUpdate = true;
  }

  dispose() { this.points.removeFromParent(); this.geo.dispose(); this.material.dispose(); }
}

let pool = null;
let last = null;
const buffer = new THREE.Vector2();

/** Called while the player's car is drawn; does work once per frame and only in a race. */
export function updateSurfaceFX(renderer, scene, group) {
  const game = globalThis.window?.__game;
  const race = game?.race;
  if (!race || race.scene !== scene) return;
  const now = performance.now();
  if (last && last.scene === scene && now - last.time < 8) return;

  if (!pool || pool.points.parent !== scene) {
    pool?.dispose();
    const preset = QUALITY_PRESETS[game.store?.settings?.quality] || QUALITY_PRESETS.high;
    pool = new SprayPool(Math.round((preset.maxParticles || 700) / 2));
    scene.add(pool.points);
    last = null;
  }
  const { x, y, z } = group.position;
  const prev = last || { x, y, z, time: now, airborne: false, vy: 0, carry: 0 };
  const dt = Math.min(0.05, (now - prev.time) / 1000);
  const speed = dt > 0 ? Math.hypot(x - prev.x, z - prev.z) / dt : 0;
  const car = race.sim.player.car;
  const env = race.config.trackId === 'mesa' ? 'desert' : null; // the one desert track
  const yaw = group.rotation.y;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const wheels = car.wheels || [];
  const look = LOOKS[surfaceLook(wheels[2]?.surface, env, race.config.weather)];
  let carry = prev.carry;

  if (look && !car.airborne && speed > 8) {
    carry += look.rate * Math.min(1, speed / 60) * dt;
    for (; carry >= 1; carry--) {
      const side = Math.random() < 0.5 ? -0.85 : 0.85;
      const drag = speed * (0.15 + Math.random() * 0.2);
      pool.spawn(x - fx * 1.7 + fz * side, y + 0.15, z - fz * 1.7 - fx * side,
        fx * drag + (Math.random() - 0.5) * 2, look.lift * Math.random(), fz * drag + (Math.random() - 0.5) * 2, look);
    }
  }
  // Landing burst, once agent 2's airborne state is present.
  if (prev.airborne && !car.airborne) {
    const burst = look || LOOKS.dust;
    const n = Math.min(60, 15 + Math.abs(prev.vy) * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 5;
      pool.spawn(x + Math.cos(a), y + 0.1, z + Math.sin(a), Math.cos(a) * v, Math.random() * 2, Math.sin(a) * v, burst);
    }
  }
  pool.material.uniforms.scale.value = renderer.getDrawingBufferSize(buffer).y / 2;
  pool.update(dt);
  last = { scene, x, y, z, time: now, carry, airborne: !!car.airborne, vy: car.vy || 0 };
}
