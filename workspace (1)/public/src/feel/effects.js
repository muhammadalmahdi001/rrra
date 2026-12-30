// What the player sees and hears: screech, skid marks, tyre smoke, nitro flames, scrapes.
import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine.js';
import { ParticleFX } from '../engine/Particles.js';
import { CameraController } from '../engine/CameraController.js';
import { h } from '../ui/dom.js';
import { tuning } from './handling.js';

let audio = null;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const race = () => window.__game?.race;

/** 0 in a straight line, up to 1 at the limit of tyre grip. */
function cornering(car) {
  if (!car || car.speed < 14) return 0;
  return clamp((Math.abs(car.yawRate * car.vLong) / (car.spec.grip * 9.81) - 0.6) / 0.35, 0, 1);
}

const updateTyres = AudioEngine.prototype.updateTyres;
AudioEngine.prototype.updateTyres = function (dt, t) {
  audio = this;
  const corner = t.active ? cornering(race()?.sim.player.car) : 0;
  updateTyres.call(this, dt, { ...t, slip: Math.max(t.slip || 0, corner * 0.8) });
};

const updateNitro = AudioEngine.prototype.updateNitro;
AudioEngine.prototype.updateNitro = function (dt, t) {
  const on = !!(t.active && t.boosting);
  if (on && !this.boostHeard) this.playNoiseBurst(0.6, 0.35, 'bandpass', 900, 0.8);
  this.boostHeard = on;
  updateNitro.call(this, dt, t);
};

// ---- skid marks ---------------------------------------------------------------------
const MAX = 900;
function makeMarks(scene) {
  const positions = new Float32Array(MAX * 18);
  const attribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', attribute);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0x050505, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2,
  }));
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { mesh, positions, attribute, next: 0, last: null };
}

function addSegment(marks, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.02 || length > 4) return;
  const ox = (-dz / length) * 0.13, oz = (dx / length) * 0.13;
  const corners = [
    [a.x + ox, a.y, a.z + oz], [a.x - ox, a.y, a.z - oz], [b.x + ox, b.y, b.z + oz],
    [b.x + ox, b.y, b.z + oz], [a.x - ox, a.y, a.z - oz], [b.x - ox, b.y, b.z - oz],
  ];
  marks.positions.set(corners.flat(), marks.next * 18);
  marks.next = (marks.next + 1) % MAX;
  marks.attribute.needsUpdate = true;
}

const updateParticles = ParticleFX.prototype.update;
ParticleFX.prototype.update = function (dt, time, state) {
  updateParticles.call(this, dt, time, state);
  const current = race();
  if (!current || current.paused) return;
  const player = current.sim.player;
  const car = player.car;
  const y = current.geom.py[player.locIndex];
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  const rear = car.wheelbase / 2, half = car.halfWidth * 0.85;
  const wheels = [1, -1].map((side) => ({
    x: car.x - fx * rear + fz * half * side,
    y: y + 0.05,
    z: car.z - fz * rear - fx * half * side,
  }));

  this.marks ||= makeMarks(this.scene);
  const sliding = car.speed > 8 && (car.drifting || cornering(car) > 0.55);
  if (sliding) {
    if (this.marks.last) wheels.forEach((w, i) => addSegment(this.marks, this.marks.last[i], w));
    if (car.drifting && Math.random() < dt * 30) {
      for (const w of wheels) this.spawnSmoke(w, { count: 1, size: 0.7, alpha: 0.4, life: 1.1, grow: 3 });
    }
  }
  this.marks.last = sliding ? wheels : null;

  if (car.boosting) {
    for (const side of [1, -1]) {
      const back = car.halfLength + 0.15;
      this.sparks.spawn(car.x - fx * back + fz * 0.45 * side, y + 0.42, car.z - fz * back - fx * 0.45 * side, {
        life: 0.12, size0: 0.75, size1: 0.1, alpha: 0.95, color: { r: 0.25, g: 0.6, b: 1 }, drag: 1,
        vx: car.vx - fx * 7, vy: 0, vz: car.vz - fz * 7,
      });
    }
  }
};

const disposeParticles = ParticleFX.prototype.dispose;
ParticleFX.prototype.dispose = function () {
  if (this.marks) {
    this.marks.mesh.removeFromParent();
    this.marks.mesh.geometry.dispose();
    this.marks.mesh.material.dispose();
    this.marks = null;
  }
  disposeParticles.call(this);
};

// ---- camera: wider view during nitro --------------------------------------------------
const updateCamera = CameraController.prototype.update;
CameraController.prototype.update = function (dt, s, opts) {
  const camera = updateCamera.call(this, dt, s, opts);
  this.punch = (this.punch || 0) + ((s.boosting ? 8 : 0) - (this.punch || 0)) * Math.min(1, dt * 6);
  if (this.punch > 0.05) {
    camera.fov = this.baseFov + this.punch;
    camera.updateProjectionMatrix();
  }
  return camera;
};

// ---- scraping a barrier -----------------------------------------------------------------
let lastScrape = 0;
window.addEventListener('apex-scrape', ({ detail }) => {
  const now = performance.now();
  if (now - lastScrape < 110) return;
  lastScrape = now;
  race()?.fx.spawnSparks(detail, 5);
  audio?.playScrape(0.4);
});

// ---- steering sensitivity, added to the game's Settings panel --------------------------
const KEY = 'apex.steering';
try { tuning.sensitivity = Number(localStorage.getItem(KEY)) || 1; } catch { /* storage blocked */ }

new MutationObserver(() => {
  for (const title of document.querySelectorAll('.card h3')) {
    const row = title.textContent === 'Settings' && title.parentElement.querySelector('.row');
    if (!row || row.querySelector('[data-steering]')) continue;
    const field = h('select', { onchange: (event) => {
      tuning.sensitivity = Number(event.target.value);
      try { localStorage.setItem(KEY, event.target.value); } catch { /* storage blocked */ }
    } }, ...[[0.7, 'Gentle'], [1, 'Normal'], [1.35, 'Sharp']].map(([value, text]) => h('option', { value, text })));
    field.value = String(tuning.sensitivity);
    row.append(h('label', { 'data-steering': '1', class: 'lbl2' }, h('div', { text: 'Steering' }), field));
  }
}).observe(document.body, { childList: true, subtree: true });
