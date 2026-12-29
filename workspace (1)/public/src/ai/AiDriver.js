// APEX VELOCITY — AI racing driver
// Follows a minimum-curvature racing line with pure-pursuit steering, a physics-derived speed
// profile, active overtaking/avoidance, nitrous strategy, recovery behaviour and personality traits.
import { clamp } from '../physics/VehiclePhysics.js';

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export const AI_PERSONALITIES = {
  aggressive: { label: 'Aggressive', speed: 1.012, steerGain: 1.9, nitroUse: 0.95, boldness: 1.0, lineNoise: 0.5, cool: 0.5, handbrake: 0 },
  technical: { label: 'Technical', speed: 1.008, steerGain: 2.05, nitroUse: 0.55, boldness: 0.75, lineNoise: 0.2, cool: 0.75, handbrake: 0 },
  balanced: { label: 'Balanced', speed: 1.0, steerGain: 1.95, nitroUse: 0.7, boldness: 0.8, lineNoise: 0.35, cool: 0.65, handbrake: 0 },
  flashy: { label: 'Flashy', speed: 1.004, steerGain: 1.9, nitroUse: 0.85, boldness: 0.9, lineNoise: 0.8, cool: 0.55, handbrake: 0 },
};

export class AiDriver {
  constructor({ geom, line, profile, spec, personality = 'balanced', skill = 1.0, seed = 1, name = 'AI', topSpeedMs = 90 }) {
    this.geom = geom;
    this.line = line;
    this.baseProfile = profile;
    this.spec = spec;
    this.personalityName = personality;
    this.p = AI_PERSONALITIES[personality] || AI_PERSONALITIES.balanced;
    this.skill = skill;
    this.name = name;
    this.topSpeedMs = topSpeedMs;
    this.rngState = (seed * 9301 + 49297) % 233280;
    this.lineNoisePhase = (seed * 1.618) % (Math.PI * 2);
    this.lineNoiseAmp = this.p.lineNoise * (0.45 + 0.25 * ((seed * 37) % 10) / 10);
    this.halfSafe = Math.max(1.4, geom.width / 2 - 2.05);
    this.maxProfile = profile.reduce((m, x) => Math.max(m, x), 1);
    this.reset();
  }

  rand() {
    this.rngState = (this.rngState * 9301 + 49297) % 233280;
    return this.rngState / 233280;
  }

  reset() {
    this.avoidOffset = 0;
    this.biasOffset = 0;
    this.stuckTime = 0;
    this.reverseTimer = 0;
    this.boostTime = 0;
    this.boostCooldown = 1 + this.rand() * 2;
    this.rubber = 1;
    this.lastInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    this.targetSpeedNow = 0;
    this.overtakeSide = 0;
    this.overtakeHold = 0;
    this.overtakeSidePrev = 0;
    this.noiseTime = this.rand() * 10;
    this.hairpinCooldown = 0;
  }

  /**
   * Compute controlling input. `racer` is the race car wrapper (car physics + location data).
   * `racers` is the full field; `raceControl` may carry {aggressive, limited}.
   */
  update(dt, racer, racers, raceControl = {}) {
    const car = racer.car;
    const geom = this.geom;
    const N = geom.count;
    const idx = racer.locIndex;
    const v = Math.max(0, car.vLong);
    this.noiseTime += dt;
    this.hairpinCooldown = Math.max(0, this.hairpinCooldown - dt);
    this.boostCooldown = Math.max(0, this.boostCooldown - dt);

    // ---- stuck recovery ------------------------------------------------------------
    if (this.reverseTimer > 0) {
      this.reverseTimer -= dt;
      const steer = -Math.sign(racer.lateral || 1) * 0.8;
      this.lastInput = { throttle: 0, brake: 1, steer, handbrake: false, nitro: false };
      return this.lastInput;
    }
    if (v < 1.3 && !racer.finished && raceControl.started) {
      this.stuckTime += dt;
      if (this.stuckTime > 2.1) {
        this.stuckTime = 0;
        this.reverseTimer = 1.0 + this.rand() * 0.5;
        this.lastInput = { throttle: 0, brake: 1, steer: -Math.sign(racer.lateral || 1), handbrake: false, nitro: false };
        return this.lastInput;
      }
    } else {
      this.stuckTime = Math.max(0, this.stuckTime - dt * 0.5);
    }

    // ---- racing line lookahead -----------------------------------------------------
    const lookDist = clamp(6.2 + v * 0.46, 7.5, 44);
    const lookBackA = Math.max(1, Math.round((v * 0.16) / geom.spacing));
    const lookIdx = (idx + Math.round(lookDist / geom.spacing)) % N;
    const speedIdx = (idx + lookBackA) % N;

    // Gentle natural line variation so each AI has its own style
    const bias = Math.sin(this.noiseTime * 0.35 + this.lineNoisePhase) * this.lineNoiseAmp;

    // ---- overtaking / avoidance ----------------------------------------------------
    let desiredAvoid = 0;
    let liftForCar = 0;
    let nearestAhead = null, nearestGap = Infinity;
    const halfSafe = this.halfSafe;
    let alongside = false;
    if (racers && racers.length > 1) {
      // Side-by-side repulsion (keeps cars from interlocking)
      for (const other of racers) {
        if (other === racer || other.finished || other.eliminated) continue;
        const gap = other.raceDist - racer.raceDist;
        const gapAbs = Math.abs(gap);
        if (gapAbs < 5.4 + v * 0.06) {
          const latDiff = racer.lateral - other.lateral;
          if (Math.abs(latDiff) < 2.7) {
            // Deterministic split: inner car stays inside, outer car moves outside.
            const dir = Math.abs(latDiff) > 0.12 ? Math.sign(latDiff) : (racer.slot < other.slot ? -1 : 1);
            desiredAvoid += dir * (2.7 - Math.abs(latDiff)) * 0.85;
            alongside = true;
            if (gap > 0 && gap < 3.0 && Math.abs(latDiff) < 1.25) {
              liftForCar = Math.max(liftForCar, 0.22 * this.p.cool);
            }
          }
        }
        if (gap > 0.5 && gap < 20 + v * 0.22) {
          if (Math.abs(other.lateral - racer.lateral) < 2.7 && gap < nearestGap) {
            nearestAhead = other; nearestGap = gap;
          }
        }
      }
      if (alongside) {
        // While wheel-to-wheel, focus on holding a safe gap instead of committing to a new lane.
        this.overtakeHold = 0;
        this.overtakeSide = 0;
      } else if (nearestAhead) {
        const other = nearestAhead;
        const baseLane = this.line.offsets[lookIdx];
        if (this.overtakeHold <= 0) {
          // Evaluate the left and right lanes around the car ahead
          const lanes = [-1, 1].map((side) => {
            const lat = other.lateral + side * 3.15;
            const inside = lat > -halfSafe && lat < halfSafe;
            let blocked = !inside;
            if (inside) {
              for (const r of racers) {
                if (r === racer || r === other || r.eliminated) continue;
                const g = Math.abs(r.raceDist - racer.raceDist);
                if (g < 11 + v * 0.13 && Math.abs(r.lateral - lat) < 2.4) { blocked = true; break; }
              }
            }
            return { side, lat, blocked, score: Math.abs(lat - baseLane) + this.rand() * 1.2 };
          });
          const free = lanes.filter((l) => !l.blocked).sort((a, b) => a.score - b.score);
          if (free.length) {
            this.overtakeSide = free[0].side;
            this.overtakeHold = 0.8 + this.rand() * 0.8;
            this.overtakeSidePrev = this.overtakeSide;
          } else {
            this.overtakeSide = 0;
            this.overtakeHold = 0.3;
          }
        }
        if (this.overtakeSide !== 0) {
          const laneTarget = other.lateral + this.overtakeSide * 3.2;
          desiredAvoid += (laneTarget - racer.lateral) * 0.8 * this.p.boldness;
        }
        // If closing fast with no lateral room, lift / brake lightly
        const closing = v - Math.max(0, other.car.vLong);
        if (nearestGap < 7.0 && Math.abs(other.lateral - racer.lateral) < 2.35) {
          liftForCar = Math.max(liftForCar, clamp((7.0 - nearestGap) / 4.5 + closing * 0.045, 0, 0.62) * this.p.cool);
        }
      }
    }
    this.overtakeHold = Math.max(0, this.overtakeHold - dt);
    if (this.overtakeHold <= 0) this.overtakeSide = 0;

    // ---- steering (pure pursuit) ---------------------------------------------------
    const baseOffset = this.line.offsets[lookIdx];
    let targetLat = baseOffset * (0.86 + 0.14 * clamp(this.skill, 0.8, 1.1)) + bias;
    this.avoidOffset += (desiredAvoid - this.avoidOffset) * Math.min(1, 5.0 * dt);
    targetLat = clamp(targetLat + this.avoidOffset, -halfSafe, halfSafe);
    const tx = geom.px[lookIdx] + geom.rx[lookIdx] * targetLat;
    const tz = geom.pz[lookIdx] + geom.rz[lookIdx] * targetLat;
    const desiredYaw = Math.atan2(tx - car.x, tz - car.z);
    const yawErr = normAngle(desiredYaw - car.yaw);
    let steer = yawErr * this.p.steerGain - car.yawRate * 0.075;
    // Near barrier edge: steer inward harder
    const edge = Math.abs(racer.lateral) - (geom.width / 2 - 2.0);
    if (edge > 0) steer += -Math.sign(racer.lateral) * Math.min(1, edge / 1.6) * 0.55;
    steer = clamp(steer, -1, 1);

    // ---- speed control -------------------------------------------------------------
    const profileNow = this.baseProfile[idx];
    const profileNext = this.baseProfile[(idx + Math.round((v * 0.32 + 4) / geom.spacing)) % N];
    let targetV = Math.min(profileNow, profileNext) * this.skill * this.p.speed * this.rubber * (raceControl.speedScale || 1);
    const vTopCap = this.topSpeedMs * (0.988 + 0.02 * (this.p.speed - 1) * 50);
    targetV = Math.min(targetV, vTopCap);
    // Corner entry safety if steering is far off the line
    if (Math.abs(yawErr) > 0.42) targetV *= Math.max(0.72, 1 - (Math.abs(yawErr) - 0.42) * 0.55);
    // If car sits at the outside edge far from the line, slow a touch for re-entry
    const lateralError = Math.abs(racer.lateral - baseOffset);
    if (lateralError > geom.width * 0.32 && v > 25) targetV *= 0.94;
    this.targetSpeedNow = targetV;

    let throttle = 0, brake = 0;
    const dv = targetV - v;
    if (dv > 0.4) throttle = 1;
    else if (dv > -0.7) throttle = clamp(0.4 + dv * 0.55, 0.15, 0.95);
    else {
      brake = clamp(-dv / 6.5, 0.08, 1);
      throttle = 0;
    }
    // Top gear / top speed: if target is near the car's maximum, simply hold throttle instead of braking
    const nearTop = targetV > vTopCap * 0.94;
    if (nearTop && v <= targetV + 1.2) { throttle = 1; brake = 0; }
    if (nearTop && v > targetV + 1.2) { throttle = 0.25; brake = 0; }
    // Lift for a car directly ahead
    if (liftForCar > 0) {
      throttle *= (1 - liftForCar);
      if (liftForCar > 0.35 && v > 8) brake = Math.max(brake, liftForCar * 0.35);
    }
    // Do not brake while cornering hard on the limit unless needed
    if (brake > 0 && Math.abs(steer) > 0.75 && v < 12) brake *= 0.7;
    // Creeping launch
    if (v < 2.5 && !racer.finished) throttle = Math.max(throttle, 1 - liftForCar);

    // ---- nitro strategy ------------------------------------------------------------
    let nitro = false;
    if (!racer.finished) {
      const ahead1 = this.baseProfile[(idx + Math.round(45 / geom.spacing)) % N];
      const ahead2 = this.baseProfile[(idx + Math.round(95 / geom.spacing)) % N];
      const straightish = ahead1 > 0.78 * this.maxProfile && ahead2 > 0.72 * this.topSpeedMs;
      if (this.boostTime > 0) {
        this.boostTime -= dt;
        nitro = car.nitro > 0.6;
        if (car.nitro <= 0.6) this.boostTime = 0;
      } else if (this.boostCooldown <= 0 && car.nitro > (this.p.nitroUse > 0.8 ? 22 : 36) && (straightish || (raceControl.finalLap && car.nitro > 60))) {
        if (this.rand() < 0.55 + this.p.nitroUse * 0.35) {
          this.boostTime = 1.1 + this.rand() * 1.5;
          this.boostCooldown = 2.2 + this.rand() * 3.2;
          nitro = true;
        } else {
          this.boostCooldown = 0.6;
        }
      }
    }

    // ---- flashy handbrake on tight hairpins ----------------------------------------
    let handbrake = false;
    if (this.p.handbrake > 0 && this.hairpinCooldown <= 0 && v > 14 && v < 30) {
      const kAhead = Math.abs(this.line.curvature[(idx + Math.round((10 + v * 0.3) / geom.spacing)) % N]);
      if (kAhead > 0.032 && Math.abs(steer) > 0.5) {
        handbrake = true;
        this.hairpinCooldown = 2.2;
      }
    }

    const input = { throttle: clamp(throttle, 0, 1), brake: clamp(brake, 0, 1), steer, handbrake, nitro };
    this.lastInput = input;
    return input;
  }
}
