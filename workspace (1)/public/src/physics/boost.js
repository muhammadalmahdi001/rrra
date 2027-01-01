// Agent 2: three boost levels from one button. No DOM use.
//   1 press          normal boost
//   press again      0.4 to 1.1 s after the first: PERFECT, stronger and uses less nitro
//   double tap       within 0.3 s with a full tank: SURGE, drains the tank in one long push
import { VehiclePhysics, clamp } from './VehiclePhysics.js';

export const BOOST = { perfectFrom: 0.4, perfectTo: 1.1, doubleTap: 0.3, surgeTank: 95, grace: 0.35 };
const PUSH = [0, 0, 3.5, 8];

const fresh = () => ({ level: 0, age: 0, off: 9, sinceTap: 9, held: false });

const baseReset = VehiclePhysics.prototype.reset;
VehiclePhysics.prototype.reset = function reset(grid) {
  baseReset.call(this, grid);
  this.boost = fresh();
  this.boostLevel = 0;
};

const baseStep = VehiclePhysics.prototype.step;
VehiclePhysics.prototype.step = function step(dt, input = {}, env = {}) {
  const b = this.boost;
  const tapped = !!input.nitro && !b.held;
  b.held = !!input.nitro;
  b.sinceTap += dt;
  if (b.level) b.age += dt;

  if (tapped) {
    let level = b.level;
    if (b.sinceTap <= BOOST.doubleTap && this.nitro >= BOOST.surgeTank - 25 * b.sinceTap) level = 3;
    else if (b.level === 1 && b.age >= BOOST.perfectFrom && b.age <= BOOST.perfectTo) level = 2;
    else if (!b.level && this.nitro > 0.5) { level = 1; b.age = 0; }
    if (level !== b.level && level > 1) this.chassisEvents?.push({ type: 'boost', level });
    b.level = level;
    b.sinceTap = 0;
  }

  // A surge keeps going without the button. Braking cancels it.
  let used = input;
  if (b.level === 3 && !(input.brake > 0.3)) used = { ...input, nitro: true, throttle: 1 };
  baseStep.call(this, dt, used, env);

  b.off = this.boosting ? 0 : b.off + dt;
  if (b.off > BOOST.grace || input.brake > 0.3) { b.level = 0; b.age = 0; }
  this.boostLevel = this.boosting ? b.level || 1 : 0;

  if (this.boostLevel > 1 && !this.airborne) {
    if (this.boostLevel === 2) this.nitro = Math.min(100, this.nitro + 9 * dt);
    const speed = Math.hypot(this.vx, this.vz);
    const push = PUSH[this.boostLevel] * clamp((this.topSpeedMs * 1.3 - speed) / (this.topSpeedMs * 0.4), 0, 1);
    this.vx += Math.sin(this.yaw) * push * dt;
    this.vz += Math.cos(this.yaw) * push * dt;
  }
  return this;
};
