// APEX VELOCITY — Vehicle dynamics
// A fixed-step arcade-simulation hybrid: power-curve engine, automatic gearbox with shift cuts,
// traction-limited drive, downforce-sensitive lateral grip, ABS-assisted braking, weight transfer,
// handbrake drifting, nitro boost and surface-dependent grip (dry / wet / snow).
// Pure JS (no rendering dependencies) so it can be unit-tested in Node and reused by AI + player.

const RHO = 1.2;
const G = 9.81;

const GEAR_FRACTIONS = {
  6: [0.19, 0.34, 0.51, 0.68, 0.85, 1.0],
  7: [0.18, 0.31, 0.45, 0.59, 0.73, 0.87, 1.0],
  8: [0.17, 0.29, 0.41, 0.54, 0.67, 0.8, 0.91, 1.0],
};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function approach(cur, target, rate, dt) {
  const d = target - cur;
  const m = rate * dt;
  if (Math.abs(d) <= m) return target;
  return cur + Math.sign(d) * m;
}

export class VehiclePhysics {
  constructor(spec) {
    this.setSpec(spec);
    this.reset({ x: 0, z: 0, yaw: 0 });
  }

  setSpec(spec) {
    this.spec = spec;
    this.mass = spec.mass;
    this.powerW = spec.power * 1000;
    this.redline = spec.sound?.redline || 8000;
    this.idle = spec.sound?.idle || 900;
    this.gearCount = spec.gears || 6;
    this.fracs = GEAR_FRACTIONS[this.gearCount] || GEAR_FRACTIONS[7];
    this.topSpeedMs = spec.topSpeed / 3.6;
    this.wheelbase = spec.dims.wheelbase;
    this.halfWidth = spec.dims.width / 2;
    this.halfLength = spec.dims.length / 2;
    this.wheelRadius = spec.dims.wheelR;

    // Aero: solve drag area so that base power in top gear balances drag at the rated top speed.
    const pTop = this.powerCurve(1.0);
    const vTop = this.topSpeedMs;
    const rollTop = 0.014 * this.mass * G;
    const aeroForce = Math.max(200, this.powerW * 0.9 * pTop / vTop - rollTop);
    this.CdA = (2 * aeroForce) / (RHO * vTop * vTop) * (spec.aeroDrag || 1);
    // Downforce coefficient (ClA): higher downforce stat = more load at speed.
    this.ClA = spec.downforce * 1.55;
    this.driveWeight = spec.drive === 'AWD' ? 0.8 : 0.68;
    this._tmp = {};
  }

  // Normalised power curve. Peaks at ~65% of redline and tapers gently beyond 1.0 (over-rev under nitro).
  powerCurve(t) {
    if (t <= 1) {
      return 0.62 + 0.38 * Math.sin(Math.PI * clamp(0.18 + 0.72 * Math.max(0, t), 0, 1));
    }
    return Math.max(0.22, 0.737 * (1 - 0.9 * Math.min(0.5, t - 1)));
  }

  reset(grid) {
    this.x = grid.x || 0;
    this.z = grid.z || 0;
    this.yaw = grid.yaw || 0;
    this.vx = 0;
    this.vz = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.steerAngle = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.speed = 0;
    this.gear = 1;
    this.rpm = this.idle;
    this.rpmNorm = 0;
    this.shiftTimer = 0;
    this.shiftFlash = 0;
    this.nitro = grid.nitro != null ? grid.nitro : 50;
    this.boosting = false;
    this.wasBoosting = false;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = 0;
    this.wheelSpin = 0;
    this.slipRear = 0;
    this.slipFront = 0;
    this.driftAngle = 0;
    this.drifting = false;
    this.damage = 0;
    this.reverseHold = 0;
    this.reverse = false;
    this.longAccel = 0;
    this.latAccel = 0;
    this.longAccelSmooth = 0;
    this.latAccelSmooth = 0;
    this.topSpeed = 0;
    this.driftDist = 0;
    this.driftScore = 0;
    this.nitroUsedTime = 0;
    this.distance = 0;
    this.events = [];
    this._lastGear = 1;
    this._wasDrifting = false;
    this._wasThrottle = false;
  }

  get speedKph() { return Math.abs(this.vLong) * 3.6; }

  /** Advance simulation by dt seconds. input: {throttle, brake, steer, handbrake, nitro}. */
  step(dt, input = {}, env = {}) {
    const spec = this.spec;
    const surface = env.surfaceGrip != null ? env.surfaceGrip : 1;
    const tc = env.tc !== false;
    const abs = env.abs !== false;
    const events = this.events;
    if (events.length > 22) events.splice(0, events.length - 10);

    const throttleIn = clamp(input.throttle || 0, 0, 1);
    const brakeIn = clamp(input.brake || 0, 0, 1);
    const steerIn = clamp(input.steer || 0, -1, 1);
    const handIn = input.handbrake ? 1 : 0;
    const nitroIn = !!input.nitro;

    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    // forward = (sin, cos), right = (cos, -sin) in (x,z)
    const fx = sinY, fz = cosY;
    const rx = cosY, rz = -sinY;
    let vLong = this.vx * fx + this.vz * fz;
    let vLat = this.vx * rx + this.vz * rz;
    const absVLong = Math.abs(vLong);
    const speed = Math.hypot(this.vx, this.vz);

    // ---- steering input smoothing -------------------------------------------------
    const steerRate = Math.abs(steerIn) < 0.01 ? 7.5 : (speed > 32 ? 3.6 : 5.2);
    this.steer = approach(this.steer, steerIn, steerRate, dt);
    // Self-centering is built into the target (steerIn = 0).
    this.steerAngle = this.steer * spec.steer;

    // ---- reverse logic -------------------------------------------------------------
    if (brakeIn > 0.05 && throttleIn < 0.05 && vLong < 0.8) {
      this.reverseHold += dt;
    } else if (brakeIn < 0.05 || throttleIn > 0.05) {
      this.reverseHold = 0;
    }
    if (this.reverseHold > 0.16 || vLong < -0.5) this.reverse = brakeIn > 0.05 && throttleIn < 0.05;
    else if (throttleIn > 0.05 && vLong >= -0.3) this.reverse = false;
    if (vLong > 0.8) this.reverse = false;

    // ---- gearbox & rpm -------------------------------------------------------------
    const movingForward = vLong >= 0;
    const frac = movingForward && !this.reverse ? this.fracs[clamp(this.gear, 1, this.gearCount) - 1] : null;
    let rpmTarget;
    let rpmNorm;
    if (this.reverse) {
      rpmNorm = clamp(Math.abs(vLong) / 14 * 0.65 + throttleIn * 0.18, 0, 1);
      rpmTarget = this.idle + rpmNorm * (this.redline - this.idle);
    } else if (frac) {
      rpmNorm = absVLong / (this.topSpeedMs * frac);
      rpmTarget = Math.max(this.idle, rpmNorm * this.redline);
      if (absVLong < 2.2) {
        // clutch slip / launch rev
        rpmTarget = this.idle + throttleIn * 0.52 * (this.redline - this.idle);
        rpmNorm = throttleIn * 0.52;
      }
    } else {
      rpmNorm = 0; rpmTarget = this.idle;
    }
    // Shift scheduling
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
    } else if (!this.reverse && movingForward) {
      if (rpmNorm > 0.94 && this.gear < this.gearCount && throttleIn > 0.05) {
        this.gear++;
        this.shiftTimer = spec.shiftTime * (throttleIn > 0.9 ? 1 : 0.8);
        this.shiftFlash = 1;
        events.push({ type: 'shift', gear: this.gear, dir: 1 });
      } else if (rpmNorm < 0.46 && this.gear > 1) {
        this.gear--;
        this.shiftTimer = spec.shiftTime * 0.7;
        this.shiftFlash = 1;
        events.push({ type: 'shift', gear: this.gear, dir: -1 });
      } else if (rpmNorm < 0.3 && this.gear > 1 && absVLong < 12) {
        this.gear = Math.max(1, this.gear - 1);
      }
    }
    this.rpmNorm = clamp(rpmNorm, 0, 1.25);
    this.rpm += (rpmTarget - this.rpm) * Math.min(1, 14 * dt);
    const pc = this.powerCurve(this.rpmNorm);

    // ---- nitro ---------------------------------------------------------------------
    const canBoost = nitroIn && this.nitro > 0.5 && throttleIn > 0.05 && movingForward && !this.reverse;
    if (canBoost) {
      this.nitro = Math.max(0, this.nitro - 25 * dt);
      this.nitroUsedTime += dt;
      if (!this.wasBoosting) events.push({ type: 'nitroStart' });
      if (this.nitro <= 0.01) events.push({ type: 'nitroEmpty' });
    } else {
      // Slow passive recharge + aggressive drift recharge
      this.nitro = Math.min(100, this.nitro + 1.35 * dt);
    }
    this.wasBoosting = this.boosting;
    this.boosting = canBoost && this.nitro > 0;

    // ---- downforce & normal load ---------------------------------------------------
    const downforce = 0.5 * RHO * this.ClA * vLong * vLong;
    const normal = this.mass * G + downforce;
    const mu = spec.grip * surface;
    const aLatMax = mu * G + (downforce / this.mass); // m/s^2

    // ---- lateral grip / drifting ---------------------------------------------------
    const hand = handIn > 0;
    let latRate = 9.4 * (0.55 + 0.45 * surface);
    if (spec.drive === 'AWD') latRate *= 1.05;
    let driftFactor = 0;
    if (hand) {
      latRate = 1.55 * (0.65 + 0.35 * surface);
      driftFactor = 1;
    } else if (this.wheelSpin > 0.3 && Math.abs(this.steer) > 0.35 && throttleIn > 0.55 && speed > 12) {
      driftFactor = this.wheelSpin * 0.55;
      latRate *= (1 - 0.42 * this.wheelSpin);
    }
    // locking the rear under handbrake also scrubs a little speed
    if (hand && speed > 2) vLong -= Math.sign(vLong) * Math.min(Math.abs(vLong), 2.2 * dt);

    // ---- yaw dynamics --------------------------------------------------------------
    let yawLimit = aLatMax / Math.max(absVLong, 1.2);
    if (hand) yawLimit *= 1.5;
    let targetYaw = 0;
    if (absVLong > 0.15) {
      targetYaw = (vLong * Math.tan(this.steerAngle)) / this.wheelbase;
      if (hand) {
        targetYaw += this.steer * 0.5 * clamp(speed / 14, 0, 1) * Math.sign(vLong || 1);
      }
    }
    targetYaw = clamp(targetYaw, -yawLimit, yawLimit);
    // Slight yaw authority reduction when ABS-less full braking (not used when ABS on)
    const yawResp = hand ? 5.6 : (8.8 + (spec.steer - 0.55) * 8);
    this.yawRate += (targetYaw - this.yawRate) * Math.min(1, yawResp * dt);
    if (absVLong < 0.6) this.yawRate *= Math.exp(-5 * dt);
    // clamp yaw rate at very low speed to avoid pirouettes
    const pirouetteLimit = 2.6;
    this.yawRate = clamp(this.yawRate, -pirouetteLimit, pirouetteLimit);

    // ---- longitudinal drive / brake forces -----------------------------------------
    let driveForce = 0;
    let braking = false;
    let shiftCut = this.shiftTimer > 0 ? 0.04 : 1;
    const damageLoss = 1 - clamp(this.damage / 100, 0, 1) * 0.08;
    const boostMult = this.boosting ? spec.nitroPower : 1;
    const limiter = (!this.boosting && this.rpmNorm > 1.005 && !this.reverse) ? 0.1 : 1;

    if (this.reverse) {
      const vAbs = Math.max(Math.abs(vLong), 1.5);
      if (brakeIn > 0.02) {
        driveForce -= Math.min(this.powerW * 0.45 * damageLoss / Math.max(vAbs, 5.5), 5000) * brakeIn;
        driveForce = Math.max(driveForce, -this.mass * 5.2);
      }
      if (vLong < -14) driveForce += (-14 - vLong) * this.mass * 4; // reverse speed limiter
    } else {
      // Throttle vs brake
      if (brakeIn > 0.03 && vLong > 0.4) {
        braking = true;
      }
      const driveIn = brakeIn > 0.03 ? 0 : throttleIn;
      if (driveIn > 0.01 && shiftCut > 0.5 && !hand) {
        const vEff = Math.max(Math.abs(vLong), 5.2);
        const raw = (this.powerW * 0.9 * damageLoss * pc * boostMult * limiter * driveIn) / vEff;
        // traction limit, includes downforce load
        let fMax = mu * normal * this.driveWeight * spec.launch;
        if (this.boosting) fMax *= 1.04;
        if (raw > fMax) {
          const excess = raw / fMax - 1;
          this.wheelSpin = Math.min(1.6, excess * 1.3 + 0.2);
          driveForce = fMax * (tc ? 1 : Math.max(0.82, 1 - 0.1 * this.wheelSpin));
        } else {
          this.wheelSpin = Math.max(0, this.wheelSpin - dt * 3.5);
          driveForce = raw;
        }
      } else {
        this.wheelSpin = Math.max(0, this.wheelSpin - dt * 4);
      }
      if (driveIn > 0.01 && shiftCut <= 0.5) {
        // brief boost-cut / ignition cut while shifting
        this.wheelSpin = Math.max(0, this.wheelSpin - dt * 2);
      }
    }

    // Convert forces into longitudinal acceleration (m/s^2)
    let aLong = driveForce / this.mass;
    // Braking force (opposes forward motion); ABS preserves steering (already decoupled).
    if (braking) {
      const brakeDecel = spec.brakeG * G * (0.55 + 0.45 * surface) * brakeIn * (abs ? 1 : 0.92);
      if (vLong > 0) {
        aLong -= brakeDecel;
        // do not reverse direction from braking alone
        if (vLong + aLong * dt < 0) aLong = -vLong / dt;
      }
    }
    // Coasting / engine braking / rolling resistance
    const coast = 1 - throttleIn;
    if (absVLong > 0.05) {
      const roll = 0.014 * G * (coast * 0.6 + 0.4) + coast * (0.22 + 0.35 * clamp(this.rpmNorm, 0, 1));
      aLong -= Math.sign(vLong) * Math.min(Math.abs(vLong) / dt, roll);
      if (!braking && throttleIn < 0.02) {
        this.wheelSpin = Math.max(0, this.wheelSpin - dt * 3);
      }
    }
    // Aerodynamic drag
    aLong -= Math.sign(vLong) * (0.5 * RHO * this.CdA * vLong * vLong) / this.mass;
    // Light lateral drag on the velocity vector
    const latDrag = 0.4 * RHO * this.CdA * Math.abs(vLat) * vLat / this.mass;

    // ---- integrate world velocity & yaw --------------------------------------------
    // Apply longitudinal accel along OLD forward, lateral drag along OLD right
    this.vx += (fx * aLong + rx * latDrag) * dt;
    this.vz += (fz * aLong + rz * latDrag) * dt;
    this.yaw += this.yawRate * dt;
    // wrap yaw
    if (this.yaw > Math.PI * 3) this.yaw -= Math.PI * 2;
    else if (this.yaw < -Math.PI * 3) this.yaw += Math.PI * 2;

    // Re-decompose on NEW heading and dampen lateral slip (tyre grip)
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw);
    const f2x = s2, f2z = c2, r2x = c2, r2z = -s2;
    let nLong = this.vx * f2x + this.vz * f2z;
    let nLat = this.vx * r2x + this.vz * r2z;
    nLat *= Math.exp(-latRate * dt);
    // Lateral friction scrubs energy slightly when sliding
    if (Math.abs(nLat) > 0.5) {
      nLong -= Math.sign(nLong) * Math.min(Math.abs(nLong), Math.abs(nLat) * 0.055 * dt * 10 * 0.1);
    }
    this.vx = f2x * nLong + r2x * nLat;
    this.vz = f2z * nLong + r2z * nLat;

    // Position integration
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.distance += Math.hypot(this.vx, this.vz) * dt;

    // Save outputs
    const prevVLong = vLong;
    this.vLong = nLong;
    this.vLat = nLat;
    this.speed = Math.hypot(nLong, nLat);
    this.longAccel = (nLong - prevVLong) / dt;
    this.latAccel = this.yawRate * nLong;
    this.longAccelSmooth += (clamp(this.longAccel, -30, 30) - this.longAccelSmooth) * Math.min(1, 6 * dt);
    this.latAccelSmooth += (clamp(this.latAccel, -30, 30) - this.latAccelSmooth) * Math.min(1, 6 * dt);

    // Slip & drift metrics
    this.driftAngle = Math.atan2(nLat, Math.max(Math.abs(nLong), 1.0));
    const wasDrifting = this.drifting;
    this.drifting = Math.abs(this.driftAngle) > 0.17 && this.speed > 7.5 && (hand || Math.abs(nLat) > 2.2);
    if (this.drifting) {
      const d = Math.hypot(this.vx, this.vz) * dt;
      this.driftDist += d;
      this.driftScore += d * (0.5 + Math.min(1, Math.abs(this.driftAngle) / 0.6));
      // drifting charges nitro
      this.nitro = Math.min(100, this.nitro + (5.2 * clamp(Math.abs(this.driftAngle) / 0.55, 0.3, 1)) * dt);
    }
    if (this.drifting && !wasDrifting) events.push({ type: 'driftStart' });
    if (!this.drifting && wasDrifting) events.push({ type: 'driftEnd', distance: this.driftDist });

    const slipMag = Math.abs(nLat) / Math.max(this.speed, 4);
    this.slipRear = clamp(slipMag * 2.6 + this.wheelSpin * 0.55 + (hand ? 0.25 : 0), 0, 1.6);
    this.slipFront = clamp(slipMag * 1.4 + (braking ? 0.18 * brakeIn * (1 - surface) : 0), 0, 1.3);

    this.throttle = throttleIn;
    this.brake = braking ? brakeIn : 0;
    this.handbrake = handIn;
    this.topSpeed = Math.max(this.topSpeed, this.speed * 3.6);
    this.shiftFlash = Math.max(0, this.shiftFlash - dt * 5);
    this._prevGear = this._lastGear;
    this._lastGear = this.gear;

    // Engine sound pops on shift lift / limiter
    if (this.rpmNorm > 1.02 && throttleIn > 0.8 && Math.random() < dt * 8) events.push({ type: 'pop' });

    return this;
  }

  /** Wall collision response. (nx,nz) points back toward the road. */
  applyWallHit(nx, nz, restitution = 0.22, scrub = 0.1, damageAdd = 0) {
    const vn = this.vx * nx + this.vz * nz;
    let impact = 0;
    if (vn < 0) {
      impact = -vn;
      this.vx -= (1 + restitution) * vn * nx;
      this.vz -= (1 + restitution) * vn * nz;
    }
    this.vx *= (1 - scrub);
    this.vz *= (1 - scrub);
    if (impact > 1) {
      const speed = Math.hypot(this.vx, this.vz);
      const tx = -nz, tz = nx;
      const side = Math.sign(this.vx * tx + this.vz * tz + 0.0001);
      this.yawRate += side * Math.min(1.4, impact * 0.028) * (this.vLong >= 0 ? 1 : -1);
      this.damage = Math.min(100, this.damage + damageAdd);
    }
    return impact;
  }

  applyCarImpulse(ix, iz, yawKick = 0) {
    this.vx += ix;
    this.vz += iz;
    this.yawRate += yawKick;
  }

  get telemetry() {
    return {
      speedKph: Math.abs(this.vLong) * 3.6,
      rpm: this.rpm,
      rpmNorm: clamp(this.rpmNorm, 0, 1.15),
      redline: this.redline,
      gear: this.reverse ? 'R' : this.gear,
      gearNum: this.gear,
      nitro: this.nitro,
      boosting: this.boosting,
      drifting: this.drifting,
      driftAngle: this.driftAngle,
      driftDist: this.driftDist,
      driftScore: this.driftScore,
      wheelSpin: this.wheelSpin,
      slip: this.slipRear,
      damage: this.damage,
      throttle: this.throttle,
      brake: this.brake,
      shiftFlash: this.shiftFlash,
      longAccel: this.longAccelSmooth,
      latAccel: this.latAccelSmooth,
      topSpeed: this.topSpeed,
      nitroUsedTime: this.nitroUsedTime,
    };
  }
}

/** Surface grip for a car spec in a given weather. Includes tyre upgrade wet bonus. */
export function surfaceGripFor(spec, weather) {
  if (!weather) return 1;
  const wetBonus = weather.wet ? (spec.wetBonus || 0) : 0;
  return clamp((weather.grip ?? 1) + wetBonus, 0.35, 1.08);
}

export { clamp, approach };
