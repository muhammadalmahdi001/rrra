// Agent 2: takedowns and slipstream. No DOM use.
// car.wrecked > 0 while a car is spinning out; car.ghost > 0 while it cannot be hit after recovery.
// Events: takedown {attacker, victim}, respawn, slipstream.
import { VehiclePhysics } from '../physics/VehiclePhysics.js';
import { RaceSimulation } from './RaceSimulation.js';

export const COMBAT = { wreckTime: 1.8, ghostTime: 2.5, hit: 4.5, hitPlayer: 9, draftDelay: 0.8 };

const baseReset = VehiclePhysics.prototype.reset;
VehiclePhysics.prototype.reset = function reset(grid) {
  baseReset.call(this, grid);
  this.wrecked = 0;
  this.ghost = 0;
  this.draft = 0;
};

const baseStep = VehiclePhysics.prototype.step;
VehiclePhysics.prototype.step = function step(dt, input = {}, env = {}) {
  this.ghost = Math.max(0, this.ghost - dt);
  if (this.wrecked <= 0) return baseStep.call(this, dt, input, env);
  this.wrecked -= dt;
  baseStep.call(this, dt, { brake: 0.5 }, env);
  this.yaw += 7 * Math.max(0, this.wrecked / COMBAT.wreckTime) * this.spinDir * dt;
  if (this.wrecked <= 0) recover(this);
  return this;
};

/** Puts a wrecked car back on the middle of the road, rolling, and safe for a moment. */
function recover(car) {
  car.wrecked = 0;
  car.ghost = COMBAT.ghostTime;
  const t = car.track;
  if (t?.geom?.placeAt) {
    const p = t.geom.placeAt(t.s, 0);
    car.x = p.x;
    car.z = p.z;
    car.yaw = p.yaw;
  }
  car.vx = Math.sin(car.yaw) * 22;
  car.vz = Math.cos(car.yaw) * 22;
  car.vLong = 22;
  car.yawRate = 0;
  car.alt = null; // let the chassis find the road again
  car.vy = 0;
  car.airborne = false;
  car.air = null;
  car.stunt = null;
  car.chassisEvents?.push({ type: 'respawn' });
}

const force = (car) => (car.boostLevel || 0) * 2 + (car.airborne ? 2 : 0);

/** A boosting or flying car that hits hard enough wrecks the other one. */
function takedown(sim, hit) {
  const a = sim.racers.find((r) => r.id === hit.a), b = sim.racers.find((r) => r.id === hit.b);
  if (!a || !b) return;
  const diff = force(a.car) - force(b.car);
  if (!diff) return;
  const [attacker, victim] = diff > 0 ? [a, b] : [b, a];
  const needed = attacker.car.boostLevel === 3 ? 1 : victim.isPlayer ? COMBAT.hitPlayer : COMBAT.hit;
  const v = victim.car;
  if (hit.strength < needed || v.wrecked > 0 || v.ghost > 0) return;
  v.wrecked = COMBAT.wreckTime;
  v.spinDir = victim.lateral >= attacker.lateral ? 1 : -1;
  v.vx *= 0.55;
  v.vz *= 0.55;
  v.damage = Math.min(100, v.damage + 10);
  attacker.car.nitro = Math.min(100, attacker.car.nitro + 20);
  sim.emit('takedown', { attacker: attacker.id, victim: victim.id, racerId: attacker.id, isPlayer: attacker.isPlayer });
}

const baseEmit = RaceSimulation.prototype.emit;
RaceSimulation.prototype.emit = function emit(type, data) {
  const out = baseEmit.call(this, type, data);
  if (type === 'carHit') takedown(this, data);
  return out;
};

/** Following closely at speed gives a tow and, for the player, nitro. */
function slipstream(sim, dt) {
  for (const r of sim.racers) {
    const car = r.car;
    if (r.eliminated || r.finished) continue;
    const behind = car.speed > 30 && Math.abs(car.yawRate) < 0.12 && !car.airborne && car.wrecked <= 0 && sim.racers.some((o) => {
      const gap = o.raceDist - r.raceDist;
      return o !== r && !o.eliminated && gap > 5 && gap < 24 && Math.abs(o.lateral - r.lateral) < 1.6;
    });
    const before = car.draft;
    car.draft = behind ? car.draft + dt : 0;
    if (car.draft < COMBAT.draftDelay) continue;
    if (before < COMBAT.draftDelay) sim.emit('slipstream', { racerId: r.id, isPlayer: r.isPlayer });
    car.vx += Math.sin(car.yaw) * 2.2 * dt;
    car.vz += Math.cos(car.yaw) * 2.2 * dt;
    if (r.isPlayer) car.nitro = Math.min(100, car.nitro + 4 * dt);
  }
}

const baseRaceStep = RaceSimulation.prototype.step;
RaceSimulation.prototype.step = function step(dt) {
  baseRaceStep.call(this, dt);
  if (this.started) slipstream(this, dt);
};

// Wrecked and recovering cars do not collide.
const baseCollide = RaceSimulation.prototype._resolveCarCollisions;
RaceSimulation.prototype._resolveCarCollisions = function resolveCarCollisions() {
  const all = this.racers;
  this.racers = all.filter((r) => r.car.wrecked <= 0 && r.car.ghost <= 0);
  baseCollide.call(this);
  this.racers = all;
};
