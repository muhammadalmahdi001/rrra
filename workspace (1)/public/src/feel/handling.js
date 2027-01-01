// Arcade handling: gentler steering, sliding barrier hits, stronger nitro, controlled drift.
// Extends the game's classes, so the original files stay as they were. No DOM use (runs in Node).
import { Input } from '../input/Input.js';
import { VehiclePhysics } from '../physics/VehiclePhysics.js';
import { RaceSimulation } from '../race/RaceSimulation.js';
import '../physics/chassis.js';
import '../physics/boost.js';
import '../physics/axles.js';
import '../race/combat.js';
import '../ai/airDriver.js';

export const tuning = { sensitivity: 1 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Turns the velocity vector by d radians, in the game's yaw convention. */
function turnVelocity(car, d) {
  const c = Math.cos(d), s = Math.sin(d), { vx, vz } = car;
  car.vx = vx * c + vz * s;
  car.vz = vz * c - vx * s;
}

// ---- keyboard and on-screen steering: taps are small, holding builds up ----------------
const readInput = Input.prototype.update;
Input.prototype.update = function update(dt) {
  const out = readInput.call(this, dt);
  if (!this.enabled) { this.feelSteer = 0; return out; }
  const k = this.keys;
  const left = k.has('KeyA') || k.has('ArrowLeft') || this.touch.left;
  const right = k.has('KeyD') || k.has('ArrowRight') || this.touch.right;
  // Nitro works on its own, without also holding the accelerator.
  if (out.nitro && out.brake < 0.05) out.throttle = 1;
  if (this.gamepadActive && !left && !right) return out;
  const target = (right ? 1 : 0) - (left ? 1 : 0);
  const cur = this.feelSteer || 0;
  const rate = target === 0 ? 9 : Math.sign(target) === -Math.sign(cur) ? 8 : 3.4;
  this.feelSteer = cur + clamp(target - cur, -rate * dt, rate * dt);
  out.steer = Math.sign(this.feelSteer) * Math.abs(this.feelSteer) ** 1.3;
  return out;
};

// ---- barriers: slide along, lose some speed once, turn the nose back ----------------
VehiclePhysics.prototype.applyWallHit = function applyWallHit(nx, nz) {
  const now = this.clock || 0;
  const fresh = now - (this.lastWall ?? -9) > 0.25;
  this.lastWall = now;
  const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
  const forward = this.vx * fx + this.vz * fz > -0.5;
  const before = Math.hypot(this.vx, this.vz);
  const vn = this.vx * nx + this.vz * nz;
  const impact = Math.max(0, -vn);
  if (vn < 0) { this.vx -= vn * nx; this.vz -= vn * nz; }

  // Direction along the wall: the way the car points, or the road direction if head-on.
  let tx = -nz, tz = nx;
  let along = fx * tx + fz * tz;
  if (Math.abs(along) < 0.4 && this.roadYaw != null) along = Math.sin(this.roadYaw) * tx + Math.cos(this.roadYaw) * tz;
  if (along < 0) { tx = -tx; tz = -tz; }
  if (forward && (impact > 1 || fx * nx + fz * nz < -0.15)) {
    this.align = { yaw: Math.atan2(tx + nx * 0.12, tz + nz * 0.12), time: 0.45 };
  }

  if (!fresh || impact <= 2 || !forward) return 0;
  const angle = Math.min(1, impact / Math.max(before, 0.1));
  const slide = Math.hypot(this.vx, this.vz) * (1 - 0.3 * angle);
  const speed = Math.max(slide, before * 0.3);
  this.vx = tx * speed + nx * 1.5;
  this.vz = tz * speed + nz * 1.5;
  this.yawRate = 0;
  return impact;
};

// ---- physics: speed-aware steering, drift control, nitro surge ----------------------
const physicsStep = VehiclePhysics.prototype.step;
VehiclePhysics.prototype.step = function step(dt, input = {}, env = {}) {
  this.clock = (this.clock || 0) + dt;
  let used = input;
  if (this.human && !input.handbrake) {
    // Full lock asks for about as much turn as the tyres can give at this speed.
    const v = Math.max(8, Math.abs(this.vLong));
    const grip = this.spec.grip * (env.surfaceGrip ?? 1) * 9.81 + (0.6 * this.ClA * v * v) / this.mass;
    const useful = clamp((Math.atan((grip * this.wheelbase) / (v * v)) * 1.25) / this.spec.steer, 0.05, 1);
    used = { ...input, steer: clamp((input.steer || 0) * useful * tuning.sensitivity, -1, 1) };
  }
  physicsStep.call(this, dt, used, env);

  if (this.align) {
    const turn = clamp(wrap(this.align.yaw - this.yaw), -4 * dt, 4 * dt);
    this.yaw += turn;
    this.align.time -= dt;
    if (this.align.time <= 0) this.align = null;
  }

  const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
  const speed = Math.hypot(this.vx, this.vz);

  if (this.boosting) {
    const top = this.topSpeedMs;
    const push = 6.5 * clamp((top * 1.2 - speed) / (top * 0.45), 0, 1);
    this.vx += fx * push * dt;
    this.vz += fz * push * dt;
  }

  if (this.human && !this.airborne && input.handbrake && speed > 10 && this.vLong > 0) {
    // Hold speed through the slide while on the throttle.
    if (input.throttle > 0.1 && speed < this.topSpeedMs * 0.9) {
      this.vx += (this.vx / speed) * 4 * dt;
      this.vz += (this.vz / speed) * 4 * dt;
    }
    // Limit the slide angle so the car does not spin out.
    const slide = wrap(Math.atan2(this.vx, this.vz) - this.yaw);
    if (Math.abs(slide) > 0.6) {
      this.yaw += slide - Math.sign(slide) * 0.6;
      this.yawRate *= 0.9;
    }
  }
  return this;
};

// ---- race: mark the player, straighten after steering, limit barrier damage ----------
const raceStep = RaceSimulation.prototype.step;
RaceSimulation.prototype.step = function step(dt) {
  if (!this.started) return raceStep.call(this, dt);
  this.player.car.human = true;
  const damage = this.racers.map((r) => {
    r.car.roadYaw = this.geom.yaw[r.locIndex];
    return r.car.damage;
  });
  raceStep.call(this, dt);
  this.racers.forEach((r, i) => {
    if (r.car.lastWall === r.car.clock) r.car.damage = Math.min(r.car.damage, damage[i] + 3);
  });

  const { car, input, locIndex } = this.player;
  const coasting = Math.abs(input.steer || 0) < 0.05 && !input.handbrake;
  if (coasting && !car.airborne && !car.align && car.vLong > 6) {
    const error = wrap(this.geom.yaw[locIndex] - car.yaw);
    if (Math.abs(error) < 0.45) {
      const turn = error * Math.min(1, 1.6 * dt);
      car.yaw += turn;
      turnVelocity(car, turn);
    }
  }
  return undefined;
};
