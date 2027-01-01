// Agent 2: AI behaviour for jumps and boost timing, layered over AiDriver.
import { AiDriver } from './AiDriver.js';
import { clamp } from '../physics/VehiclePhysics.js';

const RAMP_SIGHT = 40; // metres

const baseUpdate = AiDriver.prototype.update;
AiDriver.prototype.update = function update(dt, racer, racers, control) {
  const input = baseUpdate.call(this, dt, racer, racers, control);
  const car = racer.car;

  if (car.airborne) {
    // Level the car for landing: brake lifts the nose, throttle drops it.
    const p = car.pitch || 0;
    return { ...input, steer: 0, handbrake: false, throttle: p > 0.08 ? 1 : 0.5, brake: p < -0.08 ? 1 : 0.5 };
  }

  // Bold drivers aim for a ramp that only covers part of the road.
  const geom = this.geom, length = geom.length;
  for (const r of geom.def?.ramps || []) {
    if ((r.width ?? geom.width) >= geom.width * 0.7 || this.p.boldness < 0.8) continue;
    const ahead = (r.start * length - racer.s + length) % length;
    if (ahead < RAMP_SIGHT) input.steer = clamp(input.steer + clamp(((r.lat || 0) - racer.lateral) * 0.08, -0.25, 0.25), -1, 1);
  }

  // Confident drivers lift and press again to get a perfect boost.
  const age = car.boost?.level === 1 ? car.boost.age : 0;
  if (input.nitro && Math.abs(input.steer) < 0.1 && this.p.nitroUse > 0.8 && age > 0.6 && age < 0.63) return { ...input, nitro: false };
  return input;
};
