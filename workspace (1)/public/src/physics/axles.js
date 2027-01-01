// Agent 2: how each car behaves at the limit. Player car only, so the AI stays predictable.
// Looseness comes from the drive type, weight and downforce of the car in the catalog.
import { VehiclePhysics, clamp } from './VehiclePhysics.js';

export function handlingTraits(spec) {
  const heavy = clamp((spec.mass - 1450) / 450, 0, 1);
  const aero = clamp((spec.downforce - 0.4) / 1.2, 0, 1);
  const rwd = spec.drive === 'RWD';
  return {
    oversteer: rwd ? 0.22 * (1 - 0.5 * aero) : 0.05, // throttle on, mid-corner
    trail: 0.16 * (1 - 0.4 * heavy), // braking into a corner lightens the rear
    understeer: 0.14 * heavy,
    exitDrive: rwd ? 0 : 1.6, // all-wheel drive pulls out of corners
  };
}

const baseStep = VehiclePhysics.prototype.step;
VehiclePhysics.prototype.step = function step(dt, input = {}, env = {}) {
  baseStep.call(this, dt, input, env);
  if (!this.human || this.airborne || input.handbrake || this.vLong < 12) return this;
  const t = this.traits?.spec === this.spec ? this.traits : (this.traits = { spec: this.spec, ...handlingTraits(this.spec) });
  const steer = clamp(input.steer || 0, -1, 1);
  const turning = Math.abs(steer) > 0.35;
  const fast = clamp((this.vLong - 12) / 25, 0, 1);
  let extra = 0;
  if (turning && input.brake > 0.3) extra += t.trail * clamp(0.5 - (1 - (this.frontShare ?? 0.5)) + 0.08, 0, 0.2) * 6;
  if (turning && input.throttle > 0.8 && this.vLong < 48) extra += t.oversteer;
  this.yaw += steer * extra * fast * dt;
  this.yaw -= this.yawRate * t.understeer * fast * dt;
  if (t.exitDrive && turning && input.throttle > 0.6 && this.vLong < this.topSpeedMs * 0.7) {
    this.vx += Math.sin(this.yaw) * t.exitDrive * dt;
    this.vz += Math.cos(this.yaw) * t.exitDrive * dt;
  }
  return this;
};
