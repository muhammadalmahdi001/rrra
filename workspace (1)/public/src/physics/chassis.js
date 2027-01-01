// Agent 2: suspension, weight transfer, jumps, banking, surfaces, stunts and nitro rewards.
// Wraps the physics and race classes, like feel/handling.js. No DOM use (runs in Node).
// Conventions: car.y = metres above the road centreline (ramps and banking included, so it can be
// negative); pitch + = nose up; roll + = right side down; wheels are FL, FR, RL, RR.
// geom.surfaceY(i, lat) is world height of the road surface (fractional i); bank + = left edge raised.
import { VehiclePhysics } from './VehiclePhysics.js';
import { RaceSimulation } from '../race/RaceSimulation.js';
import { stuntNitro } from '../feel/stunts.js';

const G = 9.81;
const TAU = Math.PI * 2;
const CG_HEIGHT = 0.46;
const TRAVEL = 0.1;
const SURFACES = { asphalt: 1, kerb: 0.94, water: 0.75, gravel: 0.72, dirt: 0.68, sand: 0.6, grass: 0.55, ice: 0.42 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function rampHeight(def, length, s, lat) {
  let h = 0;
  for (const r of def?.ramps || []) {
    const u = (((s / length) % 1) + 1) % 1;
    if (u >= r.start && u < r.end && Math.abs(lat - (r.lat || 0)) <= r.width / 2) {
      h = Math.max(h, (r.height * (u - r.start)) / (r.end - r.start));
    }
  }
  return h;
}

/** Centreline altitude and the height of the driving surface relative to it at (s, lat). */
function ground(track, s, lat) {
  if (!track) return { road: 0, up: 0 };
  const { geom, def } = track;
  const road = geom.pointAtS(s).y;
  if (!geom.surfaceY) return { road, up: rampHeight(def, geom.length, s, lat) };
  return { road, up: geom.surfaceY(geom.wrapS(s) / geom.spacing, lat) - road };
}

function resetChassis(car) {
  car.y = 0; car.vy = 0; car.pitch = 0; car.roll = 0; car.airborne = false; car.stunt = null;
  car.wheels = [0, 1, 2, 3].map(() => ({ compression: 0.5, spin: 0, contact: true, surface: 'asphalt' }));
  car.body = { heave: 0, vHeave: 0, pitch: 0, vPitch: 0, roll: 0, vRoll: 0 };
  car.air = null;
  car.alt = null;
  car.frontShare = 0.5;
  car.chassisEvents = [];
}

/** Spring and damper at each wheel, loaded by acceleration through the centre of gravity. */
function suspension(car, dt, ax, ay) {
  const b = car.body, m = car.mass, wb = car.wheelbase, tw = car.halfWidth * 1.7;
  // Light cars are sprung stiffer, so they feel sharper and settle sooner.
  const freq = clamp(2.2 * (1480 / m) ** 0.8, 1.7, 3);
  const k = (m / 4) * (TAU * freq) ** 2;
  const crit = 2 * Math.sqrt((k * m) / 4);
  let force = 0, mp = 0, mr = 0;
  for (let n = 0; n < 4; n++) {
    const along = n < 2 ? wb / 2 : -wb / 2;
    const side = n % 2 ? tw / 2 : -tw / 2;
    const x = b.heave + b.pitch * along - b.roll * side; // body rise at this corner
    const v = b.vHeave + b.vPitch * along - b.vRoll * side;
    const f = car.airborne ? 0 : -k * x - crit * (v < 0 ? 0.4 : 0.65) * v;
    force += f;
    mp += f * along;
    mr -= f * side;
    car.wheels[n].compression = car.airborne ? 0 : clamp(0.5 - x / (2 * TRAVEL), 0, 1);
    car.wheels[n].contact = !car.airborne;
  }
  if (!car.airborne) {
    mp += m * ax * CG_HEIGHT; // throttle lifts the nose, brakes dip it
    mr -= m * ay * CG_HEIGHT; // turning right rolls the body onto the left side
  }
  b.vHeave += (force / m) * dt;
  b.vPitch += (mp / (m * wb * wb * 0.25)) * dt;
  b.vRoll += (mr / (m * tw * tw * 0.3)) * dt;
  b.heave = clamp(b.heave + b.vHeave * dt, -TRAVEL, TRAVEL);
  b.pitch = clamp(b.pitch + b.vPitch * dt, -0.09, 0.09);
  b.roll = clamp(b.roll + b.vRoll * dt, -0.11, 0.11);
}

function takeOff(car, input, split, drop) {
  const t = (car.vy + Math.sqrt(car.vy * car.vy + 2 * G * Math.max(0, drop))) / G;
  const slide = wrap(Math.atan2(car.vx, car.vz) - car.yaw);
  let kind = null;
  if (t >= 0.6) {
    if (Math.abs(split) > 0.25) kind = 'barrelRoll';
    else if (input.handbrake || Math.abs(slide) > 0.25) kind = 'flatSpin';
    else if (input.brake > 0.5 && t >= 0.9) kind = 'flip';
  }
  const dir = kind === 'barrelRoll' ? Math.sign(split) : Math.sign(input.steer || -slide || 1);
  const rate = kind ? TAU / (t * 0.92) : 0;
  // A flat spin turns once more or less than a full circle, so that it ends pointing where the car travels.
  const turn = kind === 'flatSpin' ? dir * TAU + slide : 0;
  car.air = { time: 0, kind, dir, angle: 0, rate, turn, pitch: car.pitch, roll: car.roll, yawRate: clamp(car.yawRate, -0.6, 0.6) };
  car.stunt = kind ? { kind, progress: 0 } : null;
  car.airborne = true;
  car.chassisEvents.push({ type: 'jump' });
}

function fly(car, dt, input, height) {
  const a = car.air;
  a.time += dt;
  car.nitro = Math.min(100, car.nitro + 8 * dt);
  if (a.kind !== 'flip') {
    a.pitch += ((input.brake || 0) - (input.throttle || 0)) * 0.35 * dt;
    a.pitch *= Math.exp(-0.8 * dt);
  }
  if (a.kind !== 'barrelRoll') {
    a.roll += (input.steer || 0) * 0.6 * dt;
    a.roll *= Math.exp(-1.2 * dt);
  }
  a.yawRate *= Math.exp(-0.6 * dt); // steering rotation dies away in the air
  if (a.kind) {
    // The take-off estimate of airtime can be long, so speed up if the ground is closer than expected.
    const left = (car.vy + Math.sqrt(car.vy * car.vy + 2 * G * Math.max(0, height))) / G;
    const rate = clamp((TAU - a.angle) / Math.max(0.05, left * 0.85), a.rate, a.rate * 2);
    const before = a.angle;
    a.angle = Math.min(TAU, a.angle + rate * dt);
    car.yaw += (a.turn * (a.angle - before)) / TAU;
    car.stunt.progress = a.angle / TAU;
  }
  car.pitch = a.pitch + (a.kind === 'flip' ? a.angle : 0);
  car.roll = a.kind === 'barrelRoll' ? a.roll * (1 - a.angle / TAU) + a.dir * a.angle : a.roll;
}

function land(car, fall) {
  const a = car.air;
  const slide = Math.abs(wrap(Math.atan2(car.vx, car.vz) - car.yaw));
  const done = !a.kind || a.angle > TAU * 0.9;
  const bad = !done || fall > 9 || Math.abs(wrap(car.pitch)) > 0.35 || Math.abs(wrap(car.roll)) > 0.35 || slide > 0.5;
  const keep = bad ? 0.7 : 1 - Math.min(fall, 9) * 0.004;
  car.vx *= keep;
  car.vz *= keep;
  if (bad) car.damage = Math.min(100, car.damage + 6);
  if (a.kind && !bad) {
    car.nitro = Math.min(100, car.nitro + stuntNitro(a.kind) * 100);
    car.chassisEvents.push({ type: 'stunt', kind: a.kind });
  }
  car.body.vHeave = -Math.min(1.5, fall * 0.22);
  car.air = null;
  car.stunt = null;
  car.airborne = false;
  // A bad landing is reported as a hard one so that no stunt points are given.
  car.chassisEvents.push({ type: 'land', impact: bad ? Math.max(9.5, fall) : fall, bad });
}

const baseReset = VehiclePhysics.prototype.reset;
VehiclePhysics.prototype.reset = function reset(grid) {
  baseReset.call(this, grid);
  resetChassis(this);
};

const baseStep = VehiclePhysics.prototype.step;
VehiclePhysics.prototype.step = function step(dt, input = {}, env = {}) {
  const track = this.track, geom = track?.geom;
  const s = track?.s || 0, lat = track?.lat || 0, i = track?.index || 0;
  const bank = geom?.bankAt?.(i) || 0;
  let surface = 0;
  const heights = this.wheels.map((w, n) => {
    const side = (n % 2 ? 1 : -1) * this.halfWidth * 0.85;
    const raw = geom?.surfaceAt?.(i, lat + side) || 'asphalt';
    w.surface = typeof raw === 'string' ? raw : 'asphalt';
    surface += (typeof raw === 'number' ? raw : SURFACES[raw] ?? 1) / 4;
    return ground(track, s + (n < 2 ? 0.5 : -0.5) * this.wheelbase, lat + side).up;
  });

  const bankDrop = geom?.surfaceY ? Math.tan(bank) * this.halfWidth * 1.7 : 0;
  const before = { x: this.x, z: this.z, vx: this.vx, vz: this.vz, yaw: this.yaw };
  // Load on the front axle sharpens turn-in; banking adds grip when turning into it.
  const transfer = clamp(1 + (this.frontShare - 0.5) * 0.35, 0.95, 1.06);
  const banking = 1 + clamp(Math.sin(bank) * Math.sign(input.steer || 0) * 0.8, -0.25, 0.35);
  const used = this.airborne ? input : { ...input, steer: clamp((input.steer || 0) * transfer, -1, 1) };
  baseStep.call(this, dt, used, { ...env, surfaceGrip: (env.surfaceGrip ?? 1) * surface * banking });

  if (this.airborne) {
    // No tyre forces in the air: keep the take-off momentum.
    const drag = Math.exp(-0.04 * dt);
    this.vx = before.vx * drag;
    this.vz = before.vz * drag;
    this.x = before.x + this.vx * dt;
    this.z = before.z + this.vz * dt;
    this.yawRate = this.air.yawRate;
    this.yaw = before.yaw + (this.air.kind === 'flatSpin' ? 0 : this.air.yawRate) * dt;
    this.vLong = this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw);
    this.vLat = this.vx * Math.cos(this.yaw) - this.vz * Math.sin(this.yaw);
    this.drifting = false;
    this.wheelSpin = 0;
  }

  const here = ground(track, s, lat);
  const up = heights.reduce((a, h) => a + h, 0) / 4;
  const floor = here.road + up;
  if (this.alt === null) { this.alt = floor; this.lastFloor = floor; }
  const slopeSpeed = clamp((floor - this.lastFloor) / dt, -12, 12);
  const vy = this.vy - G * dt;
  const free = this.alt + vy * dt;

  if (!this.airborne) {
    if (free - floor > 0.07 && this.speed > 8) {
      this.alt = free;
      this.vy = vy;
      takeOff(this, input, this.split || 0, free - here.road);
    } else {
      // On the ground the car follows the surface. Keep a short memory of its climb rate.
      this.alt = floor;
      this.vy += (slopeSpeed - this.vy) * Math.min(1, 25 * dt);
      // Left-to-right height difference from ramps alone: banking must not start a barrel roll.
      this.split = (heights[0] + heights[2] - heights[1] - heights[3]) / 2 - bankDrop;
    }
  } else {
    this.alt = free;
    this.vy = vy;
    fly(this, dt, input, free - floor);
    if (free <= floor && this.vy <= slopeSpeed) {
      const fall = slopeSpeed - this.vy;
      this.alt = floor;
      this.vy = 0;
      land(this, fall);
    }
  }
  this.lastFloor = floor;
  this.y = this.alt - here.road;

  const ax = this.airborne ? 0 : clamp(this.longAccelSmooth, -14, 14);
  const ay = this.airborne ? 0 : clamp(this.latAccelSmooth, -14, 14);
  this.frontShare = clamp(0.5 - (ax * CG_HEIGHT) / (G * this.wheelbase), 0.3, 0.7);
  suspension(this, dt, ax, ay);
  if (!this.airborne) {
    const slope = Math.atan2(heights[0] + heights[1] - heights[2] - heights[3], this.wheelbase * 2);
    this.pitch = this.body.pitch + slope;
    this.roll = this.body.roll + Math.atan2((this.split || 0) + bankDrop, this.halfWidth * 1.7);
  }
  const spin = this.vLong / this.wheelRadius;
  this.wheels.forEach((w, n) => { w.spin = spin * (n > 1 ? 1 + this.wheelSpin * 0.5 : 1); });
  return this;
};

/** Smashable objects (trackDef.smashables = [{id, at, lat}], at = lap fraction). */
function smash(sim) {
  const p = sim.player, car = p.car;
  const list = sim.trackDef.smashables;
  if (!list?.length) return;
  sim.smashed ||= new Set();
  list.forEach((o, n) => {
    const id = o.id ?? n, key = id + ':' + p.laps;
    const ahead = p.s - o.at * sim.length;
    if (sim.smashed.has(key) || Math.abs(ahead) > 2.5 || Math.abs(p.lateral - o.lat) > 1.8 || car.y > 1.5) return;
    sim.smashed.add(key);
    car.nitro = Math.min(100, car.nitro + 5);
    sim.emit('smash', { id, position: { x: car.x, y: sim.geom.pointAtS(p.s).y, z: car.z }, isPlayer: true, racerId: 'player' });
  });
}

const baseRaceStep = RaceSimulation.prototype.step;
RaceSimulation.prototype.step = function step(dt) {
  if (!this.started) return baseRaceStep.call(this, dt);
  const track = { geom: this.geom, def: this.trackDef };
  for (const r of this.racers) r.car.track = { ...track, s: r.s, lat: r.lateral, index: r.locIndex };
  baseRaceStep.call(this, dt);
  for (const r of this.racers) {
    for (const e of r.car.chassisEvents) {
      const { type, ...data } = e;
      this.emit(type, { ...data, racerId: r.id, isPlayer: r.isPlayer });
    }
    r.car.chassisEvents.length = 0;
  }
  if (!this.playerDone) smash(this);
  return undefined;
};

// feel/awareness.js detects near misses; this pays them out in nitro.
const baseEmit = RaceSimulation.prototype.emit;
RaceSimulation.prototype.emit = function emit(type, data) {
  if (type === 'nearMiss') this.player.car.nitro = Math.min(100, this.player.car.nitro + 7);
  return baseEmit.call(this, type, data);
};

// A car well above the road passes over the others.
const baseCollide = RaceSimulation.prototype._resolveCarCollisions;
RaceSimulation.prototype._resolveCarCollisions = function resolveCarCollisions() {
  const all = this.racers;
  this.racers = all.filter((r) => r.car.y < 1.3);
  baseCollide.call(this);
  this.racers = all;
};
