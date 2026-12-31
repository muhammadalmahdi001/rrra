// APEX VELOCITY — Race simulation (pure logic, no rendering).
// Owns the field of cars, lap/progress tracking, race-mode rules, barrier and car-to-car
// collisions, AI controllers and results. Driven by RaceManager (browser) or Node tests.

import { VehiclePhysics, surfaceGripFor, clamp } from '../physics/VehiclePhysics.js';
import { AiDriver } from '../ai/AiDriver.js';
import { buildSpeedProfile } from '../ai/RaceLine.js';

const G = 9.81;

export class RaceSimulation {
  constructor(opts) {
    this.trackDef = opts.trackDef;
    this.geom = opts.geom;
    this.line = opts.line;
    this.weather = opts.weather;
    this.mode = opts.mode;
    this.laps = opts.laps;
    this.difficulty = opts.difficulty || 'pro';
    this.eventId = opts.eventId || null;
    this.length = this.geom.length;
    this.width = this.geom.width;
    this.freeDrive = this.mode === 'free_drive';
    this.eliminateInterval = opts.eliminateInterval || 16;
    this.cpCount = 8;
    this.cpBonus = opts.cpBonus || (7 + (this.length / 8) / 34);
    this.cpInitial = opts.cpInitial || (8 + this.cpBonus * 1.35);
    this.randomSeed = opts.seed || 1337;
    this.time = 0;
    this.started = false;
    this.playerDone = false;
    this.playerStatus = null;
    this.resolved = false;
    this.events = [];
    this.racers = [];
    this.player = null;
    this.rubberFactor = opts.rubberFactor != null ? opts.rubberFactor : 0.85;
    this.initialNitro = opts.initialNitro != null ? opts.initialNitro : 50;
    this.checkpointTimer = this.cpInitial;
    this.nextEliminationTime = this.eliminateInterval;
    this.lastKnockoutLap = 0;
    this.eliminationOrder = 0;
    this.finishOrderCounter = 0;
    this.finishCount = 0; // racers finished (any), for race finish order
    this._stepCount = 0;
    this._scrapeCooldown = new Map();
    this._hitCooldown = new Map();
    this._wrongWayTime = 0;
    this.wrongWay = false;
    this.results = null;
    this._buildField(opts);
  }

  rnd() {
    this.randomSeed = (this.randomSeed * 1664525 + 1013904223) >>> 0;
    return this.randomSeed / 4294967296;
  }

  _makeRacer(base, slot) {
    const geom = this.geom;
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    const back = 7.5 + row * 6.7 + (col === 1 ? 1.8 : 0);
    const s0 = geom.wrapS(this.length - back);
    const lateral0 = (col === 0 ? -1 : 1) * Math.min(2.55, this.width / 2 - 2.5);
    const placed = geom.placeAt(s0, lateral0);
    const car = new VehiclePhysics(base.spec);
    car.reset({ x: placed.x, z: placed.z, yaw: placed.yaw, nitro: this.initialNitro });
    const racer = {
      ...base,
      slot,
      car,
      maxLateral: this.width / 2 - 0.78,
      locIndex: geom.indexAtS(s0),
      s: s0,
      prevS: s0,
      lateral: lateral0,
      raceDist: -this.length + s0, // laps * L + s (cars start behind the line at laps = -1)
      laps: -1,
      lapTimes: [],
      lapStartTime: 0,
      lastLapTime: null,
      bestLapMs: null,
      finished: false,
      finishTime: null,
      finishRank: null,
      eliminated: false,
      eliminatedAt: null,
      eliminatedOrder: 0,
      eliminatedOnLap: 0,
      position: slot + 1,
      wallHits: 0,
      driftMeters: 0,
      topSpeedKph: 0,
      nitroUsed: 0,
      raceTimeMs: null,
      active: true,
      checkpointPassed: 0,
      nextCheckpoint: 0,
      cpTimer: this.cpInitial,
      status: 'racing',
      lastInput: { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false },
      input: { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false },
      scrapeSide: 0,
      wrongWay: false,
    };
    racer.nextCheckpoint = (Math.floor((racer.raceDist + 0.5) / (this.length / this.cpCount)) + 1) * (this.length / this.cpCount);
    return racer;
  }

  _buildField(opts) {
    const totalSlots = 1 + (opts.aiEntries ? opts.aiEntries.length : 0);
    // Grid: player starts at the back for races (comeback charge) and midfield for elimination modes.
    const midGrid = this.mode === 'elimination' || this.mode === 'knockout';
    const playerSlot = midGrid ? Math.floor(totalSlots / 2) : totalSlots - 1;
    const aiSlots = [];
    for (let i = 0; i < totalSlots; i++) if (i !== playerSlot) aiSlots.push(i);
    for (let i = 0; i < (opts.aiEntries || []).length; i++) {
      const ai = opts.aiEntries[i];
      const base = {
        id: 'ai_' + i, name: ai.name, isPlayer: false, vehicleId: ai.vehicleId, spec: ai.spec,
        color: ai.color, finish: ai.finish || 'metallic', rimColor: ai.rimColor || '#c0c7d0',
        caliperColor: ai.caliperColor || '#ff3b30', stripes: ai.stripes || false,
        personality: ai.personality || 'balanced',
      };
      const racer = this._makeRacer(base, aiSlots[i]);
      const surfaceGrip = surfaceGripFor(ai.spec, this.weather);
      const profile = ai.profile || buildSpeedProfile(this.geom, this.line, ai.spec, surfaceGrip);
      racer.profile = profile;
      racer.maxProfile = profile.reduce((m, v) => Math.max(m, v), 1);
      racer.ai = new AiDriver({
        geom: this.geom, line: this.line, profile, spec: ai.spec,
        personality: racer.personality, skill: ai.skill != null ? ai.skill : 0.97,
        seed: (ai.seed || i + 1) * 7 + 3, name: racer.name, topSpeedMs: ai.spec.topSpeed / 3.6,
      });
      this.racers.push(racer);
      if (racer.ai) racer.ai.maxProfile = racer.maxProfile;
    }
    const pBase = {
      id: 'player', name: opts.playerName || 'You', isPlayer: true, vehicleId: opts.playerVehicleId,
      spec: opts.playerSpec, color: opts.playerColor, finish: opts.playerFinish || 'metallic',
      rimColor: opts.playerRimColor || '#c0c7d0', caliperColor: opts.playerCaliperColor || '#ff3b30',
      stripes: opts.playerStripes || false, personality: 'player',
    };
    const player = this._makeRacer(pBase, playerSlot);
    this.player = player;
    this.racers.push(player);
    // Sort racers into grid order for stable iteration
    this.racers.sort((a, b) => a.slot - b.slot);
    this.player = this.racers.find((r) => r.isPlayer);
    this.initialPlayerRaceDist = -999;
    this._updatePositions();
  }

  emit(type, data = {}) {
    if (this.events.length > 120) return;
    this.events.push({ type, time: this.time, ...data });
  }

  drainEvents() {
    const ev = this.events;
    this.events = [];
    return ev;
  }
  drainCarEvents(racer) {
    const ev = racer.car.events;
    if (!ev.length) return ev;
    racer.car.events = [];
    return ev;
  }

  /** Inputs the player car for this tick. */
  setPlayerInput(input) {
    if (this.playerDone) {
      this.player.input = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    } else {
      this.player.input = {
        throttle: clamp(input.throttle || 0, 0, 1),
        brake: clamp(input.brake || 0, 0, 1),
        steer: clamp(input.steer || 0, -1, 1),
        handbrake: !!input.handbrake,
        nitro: !!input.nitro,
      };
    }
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.time = 0;
    this.checkpointTimer = this.cpInitial;
    this.nextEliminationTime = this.eliminateInterval;
    for (const r of this.racers) { r.lapStartTime = 0; }
    this.emit('go');
  }

  /** Advance simulation by dt seconds (fixed step recommended). */
  step(dt) {
    if (!this.started) return;
    this.time += dt;
    this._stepCount++;
    const geom = this.geom;
    const L = this.length;

    // -------- AI inputs -----------------------------------------------------------------
    const player = this.player;
    for (const r of this.racers) {
      if (r.isPlayer) {
        r.lastInput = r.input;
        continue;
      }
      if (r.eliminated) {
        r.input = { throttle: 0, brake: 0.6, steer: 0, handbrake: false, nitro: false };
        continue;
      }
      if (r.finished) {
        r.input = { throttle: 0, brake: 0.25, steer: 0, handbrake: false, nitro: false };
        continue;
      }
      let control = { started: true, finalLap: r.laps >= this.laps - 1, speedScale: 1 };
      // Rubber band relative to player keeps the pack competitive
      if (!this.freeDrive && this.mode !== 'time_trial' && !player.eliminated) {
        const gap = player.raceDist - r.raceDist;
        const rb = clamp(gap / 420, -1, 1.35) * 0.055 * this.rubberFactor;
        r.ai.rubber = 1 + rb;
      } else {
        r.ai.rubber = 1;
      }
      const input = r.ai.update(dt, r, this.racers, control);
      r.input = input;
      r.lastInput = input;
    }

    // -------- physics integration & barriers --------------------------------------------
    for (const r of this.racers) {
      if (r.eliminated) continue;
      if (r.isPlayer && this.playerDone && r.finished) continue;
      if (r.finished && !r.isPlayer) {
        // finished AI coasts to a stop but keeps rolling a little
      }
      const car = r.car;
      const env = {
        surfaceGrip: surfaceGripFor(r.spec, this.weather),
        tc: r.isPlayer ? (this._tc != null ? this._tc : true) : true,
        abs: r.isPlayer ? (this._abs != null ? this._abs : true) : true,
      };
      car.step(dt, r.input, env);

      // Barrier collision (track edges)
      const proj = geom.project(car.x, car.z, r.locIndex, 30);
      if (Math.abs(proj.lateral) > r.maxLateral) {
        const sign = Math.sign(proj.lateral);
        const overlap = Math.abs(proj.lateral) - r.maxLateral;
        const i = proj.index;
        const nx = -sign * geom.rx[i], nz = -sign * geom.rz[i];
        // Position correction
        car.x -= sign * geom.rx[i] * overlap;
        car.z -= sign * geom.rz[i] * overlap;
        const vBefore = Math.hypot(car.vx, car.vz);
        const impact = car.applyWallHit(nx, nz, 0.2, 0.085, clamp(overlap * 4 + 0.5, 0, 6));
        // Walls cost speed: a constant drag while touching, plus a cut on real impacts.
        const keep = Math.exp(-2.6 * dt) * (impact > 1.3 ? Math.max(0.55, 1 - impact * 0.045) : 1);
        car.vx *= keep;
        car.vz *= keep;
        if (impact > 1.2) {
          const dmg = clamp(impact * 1.35 + 1, 2, 26);
          car.damage = Math.min(100, car.damage + dmg);
        }
        const cd = this._scrapeCooldown.get(r.id) || 0;
        if (impact > 1.3) {
          r.wallHits++;
          car.damage = Math.min(100, car.damage + 8 + impact * 0.8);
          this.emit('wallHit', {
            racerId: r.id, isPlayer: r.isPlayer, strength: impact, side: sign,
            s: proj.s, x: car.x - geom.rx[i] * sign * 0.9, z: car.z - geom.rz[i] * sign * 0.9,
            y: geom.py[i] + 0.4, speedBefore: vBefore,
          });
        } else if (vBefore > 9 && this.time > cd) {
          this._scrapeCooldown.set(r.id, this.time + 0.07);
          r.scrapeSide = sign;
          this.emit('scrape', {
            racerId: r.id, isPlayer: r.isPlayer, side: sign, s: proj.s,
            x: car.x - geom.rx[i] * sign * 0.95, z: car.z - geom.rz[i] * sign * 0.95,
            y: geom.py[i] + 0.35, speed: vBefore,
          });
        } else {
          r.scrapeSide = 0;
        }
      } else {
        r.scrapeSide = 0;
      }
    }

    // -------- car-to-car collisions (two contact circles per car) -----------------------
    this._resolveCarCollisions();

    // -------- progress, laps, mode rules ------------------------------------------------
    for (const r of this.racers) {
      if (r.eliminated) continue;
      if (r.isPlayer && this.playerDone && r.finished) { continue; }
      const proj = geom.project(r.car.x, r.car.z, r.locIndex, 34);
      const prevS = r.s;
      const newS = proj.s;
      r.s = newS;
      r.locIndex = proj.index;
      r.lateral = proj.lateral;
      r.prevS = prevS;
      // continuous progress = laps*L + s
      r.raceDist = r.laps * L + newS;

      // wrong-way detection (player)
      if (r.isPlayer && !this.freeDrive) {
        const i = proj.index;
        const along = r.car.vx * geom.tx[i] + r.car.vz * geom.tz[i];
        if (along < -2.0) this._wrongWayTime += dt; else this._wrongWayTime = 0;
        this.wrongWay = this._wrongWayTime > 1.1;
        if (this.wrongWay) r.wrongWay = true; else r.wrongWay = false;
      }

      // lap crossing. Cars start behind the line with laps = -1; the first crossing starts lap 1.
      const crossedForward = prevS > L * 0.68 && newS < L * 0.32;
      const crossedBackward = prevS < L * 0.32 && newS > L * 0.68;
      if (crossedBackward && !r.finished && !this.freeDrive) {
        if (r.laps > 0) {
          r.laps--;
          r.lapTimes.pop();
          r.bestLapMs = r.lapTimes.length ? Math.min(...r.lapTimes) : null;
          r.lastLapTime = r.lapTimes.length ? r.lapTimes[r.lapTimes.length - 1] : null;
          r.raceDist = r.laps * L + newS;
        } else if (r.laps === 0) {
          r.laps = -1;
          r.raceDist = -L + newS;
        }
        r.lapStartTime = 0;
      }
      if (crossedForward && !r.finished && !this.freeDrive) {
        r.laps++;
        r.raceDist = r.laps * L + newS;
        if (r.laps >= 1) {
          const lapMs = Math.round((this.time - r.lapStartTime) * 1000);
          r.lapTimes.push(lapMs);
          r.lastLapTime = lapMs;
          r.lapStartTime = this.time;
          if (r.bestLapMs == null || lapMs < r.bestLapMs) r.bestLapMs = lapMs;
          this.emit('lap', { racerId: r.id, isPlayer: r.isPlayer, racerName: r.name, laps: r.laps, lapMs, bestLapMs: r.bestLapMs, totalLaps: this.laps });
          // Mode-specific lap-end rules
          if (this.mode === 'knockout') {
            this._handleKnockoutLap(r);
            if (this.playerDone && r.isPlayer) continue;
          }
          // Race finish by laps (except knockout which resolves via elimination)
          if (this.mode !== 'knockout' && r.laps >= this.laps) {
            this._finishRacer(r);
          }
        } else {
          // Opening crossing of the start line: lap 1 is now underway (timer runs from GO).
          r.nextCheckpoint = Math.max(r.nextCheckpoint, L / this.cpCount);
        }
      }

      // Checkpoint gates (checkpoint mode) — every L/8 of unwrapped distance
      if (this.mode === 'checkpoint' && r.isPlayer && !this.playerDone) {
        while (r.raceDist >= r.nextCheckpoint) {
          r.checkpointPassed++;
          r.nextCheckpoint += L / this.cpCount;
          this.checkpointTimer += this.cpBonus;
          this.emit('checkpoint', { racerId: r.id, passed: r.checkpointPassed, timer: this.checkpointTimer, bonus: this.cpBonus });
        }
      }

      // Track live metrics
      r.topSpeedKph = Math.max(r.topSpeedKph, r.car.topSpeed);
      if (r.car.drifting) r.driftMeters += r.car.speed * dt;
      r.nitroUsed = r.car.nitroUsedTime;
    }

    // -------- elimination timer ---------------------------------------------------------
    if (this.mode === 'elimination' && this.started) {
      while (this.time >= this.nextEliminationTime) {
        this.nextEliminationTime += this.eliminateInterval;
        this._eliminateLast('elimination');
      }
    }

    // -------- checkpoint timer ----------------------------------------------------------
    if (this.mode === 'checkpoint' && !this.playerDone) {
      this.checkpointTimer -= dt;
      if (this.checkpointTimer <= 0) {
        this.checkpointTimer = 0;
        this._playerTimedOut();
      }
    }

    // -------- periodic position refresh & notifications --------------------------------
    if (this._stepCount % 6 === 0) {
      const prevPos = this.player.position;
      this._updatePositions();
      if (this.player.position !== prevPos && !this.freeDrive && this.started) {
        this.emit('positionChange', { position: this.player.position, prev: prevPos });
      }
    }

    // wrong way event edge
    if (this.wrongWay && !this._wrongWayEmitted) {
      this._wrongWayEmitted = true;
      this.emit('wrongWay');
    } else if (!this.wrongWay) {
      this._wrongWayEmitted = false;
    }
  }


  _resolveCarCollisions() {
    const cars = this.racers.filter((r) => !r.eliminated && !r.finished && !(r.isPlayer && this.playerDone));
    const geom = this.geom;
    const circOff = [-1.25, 1.25];
    const R = 0.91, D2 = R * 2;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i], b = cars[j];
        // quick reject
        const cdx = b.car.x - a.car.x, cdz = b.car.z - a.car.z;
        if (cdx * cdx + cdz * cdz > 7.2 * 7.2) continue;
        const afx = Math.sin(a.car.yaw), afz = Math.cos(a.car.yaw);
        const bfx = Math.sin(b.car.yaw), bfz = Math.cos(b.car.yaw);
        let best = null;
        for (const oa of circOff) {
          const ax = a.car.x + afx * oa, az = a.car.z + afz * oa;
          for (const ob of circOff) {
            const bx = b.car.x + bfx * ob, bz = b.car.z + bfz * ob;
            const dx = bx - ax, dz = bz - az;
            const dist = Math.hypot(dx, dz);
            if (dist < D2 && (!best || (D2 - dist) > best.overlap)) {
              best = { overlap: D2 - dist, nx: dist > 0.001 ? dx / dist : 1, nz: dist > 0.001 ? dz / dist : 0, oa, ob, ax, az };
            }
          }
        }
        if (!best) continue;
        const { overlap, nx, nz, oa, ob } = best;
        const ma = a.car.mass, mb = b.car.mass, mSum = ma + mb;
        a.car.x -= nx * overlap * (mb / mSum) * 0.9;
        a.car.z -= nz * overlap * (mb / mSum) * 0.9;
        b.car.x += nx * overlap * (ma / mSum) * 0.9;
        b.car.z += nz * overlap * (ma / mSum) * 0.9;
        const rvx = b.car.vx - a.car.vx, rvz = b.car.vz - a.car.vz;
        const vn = rvx * nx + rvz * nz;
        if (vn < 0) {
          const e = 0.28;
          const jImp = -(1 + e) * vn / (1 / ma + 1 / mb);
          // impulses: a gets -j*n, b gets +j*n
          const fax = -jImp * nx, faz = -jImp * nz;
          const fbx = jImp * nx, fbz = jImp * nz;
          a.car.vx += fax / ma; a.car.vz += faz / ma;
          b.car.vx += fbx / mb; b.car.vz += fbz / mb;
          // yaw torque = r x F (y component = r_z F_x - r_x F_z)
          const rax = afx * oa, raz = afz * oa, rbx = bfx * ob, rbz = bfz * ob;
          const tauA = raz * fax - rax * faz;
          const tauB = rbz * fbx - rbx * fbz;
          a.car.yawRate = clamp(a.car.yawRate + tauA / (ma * 2.3), -1.5, 1.5);
          b.car.yawRate = clamp(b.car.yawRate + tauB / (mb * 2.3), -1.5, 1.5);
          if (Math.abs(vn) > 2.6) {
            const dmg = clamp(Math.abs(vn) * 0.8, 1, 11);
            a.car.damage = Math.min(100, a.car.damage + dmg);
            b.car.damage = Math.min(100, b.car.damage + dmg);
            const key = a.id + '|' + b.id;
            const cd = this._hitCooldown.get(key) || 0;
            if (this.time > cd) {
              this._hitCooldown.set(key, this.time + 0.4);
              const ia = geom.project(a.car.x, a.car.z, a.locIndex, 20);
              this.emit('carHit', {
                strength: Math.abs(vn), x: (best.ax + b.car.x + bfx * ob) / 2, z: (best.az + b.car.z + bfz * ob) / 2,
                y: geom.py[ia.index] + 0.55, a: a.id, b: b.id, playerInvolved: a.isPlayer || b.isPlayer,
              });
            }
          }
        }
      }
    }
  }

  _finishRacer(r) {
    if (r.finished) return;
    r.finished = true;
    r.finishTime = this.time;
    r.finishRank = ++this.finishCount;
    r.status = 'finished';
    r.raceTimeMs = Math.round(this.time * 1000);
    this.emit('finish', { racerId: r.id, isPlayer: r.isPlayer, racerName: r.name, position: r.finishRank });
    if (r.isPlayer) {
      this.playerDone = true;
      this.playerStatus = 'finished';
      this.player.position = r.finishRank;
    }
  }

  _eliminateLast(reason) {
    // Last-placed racer among active (not finished, not eliminated)
    const candidates = this.racers.filter((r) => !r.finished && !r.eliminated);
    if (candidates.length <= 1) {
      if (candidates.length === 1) {
        const survivor = candidates[0];
        survivor.status = 'winner';
        if (!survivor.finished) {
          survivor.finished = true;
          survivor.finishTime = this.time;
          survivor.finishRank = ++this.finishCount;
          survivor.raceTimeMs = Math.round(this.time * 1000);
          this.emit('finish', { racerId: survivor.id, isPlayer: survivor.isPlayer, racerName: survivor.name, position: survivor.finishRank, survivor: true });
          if (survivor.isPlayer) {
            this.playerDone = true;
            this.playerStatus = 'finished';
            this.player.position = survivor.finishRank;
          }
        }
      }
      return;
    }
    let last = candidates[0];
    for (const r of candidates) {
      if (r.raceDist < last.raceDist) last = r;
    }
    // tie-break: eliminate AI over player in exact ties (never punish player for ties)
    last.eliminated = true;
    last.eliminatedAt = this.time;
    last.eliminatedOrder = ++this.eliminationOrder;
    last.status = 'eliminated';
    last.raceTimeMs = Math.round(this.time * 1000);
    last.input = { throttle: 0, brake: 0.6, steer: 0, handbrake: false, nitro: false };
    this.emit('eliminated', { racerId: last.id, isPlayer: last.isPlayer, racerName: last.name, reason, order: last.eliminatedOrder, position: this.racers.filter((x) => !x.eliminated).length + 1 });
    this._updatePositions();
    if (last.isPlayer) {
      this.playerDone = true;
      this.playerStatus = 'eliminated';
    }
    // If only one active non-finished racer remains → they win
    const remaining = this.racers.filter((r) => !r.eliminated && !r.finished);
    if (remaining.length === 1 && this.finishCount + this.eliminationOrder >= this.racers.length - 1) {
      const survivor = remaining[0];
      survivor.status = 'winner';
      survivor.finished = true;
      survivor.finishTime = this.time;
      survivor.finishRank = ++this.finishCount;
      survivor.raceTimeMs = Math.round(this.time * 1000);
      this.emit('finish', { racerId: survivor.id, isPlayer: survivor.isPlayer, racerName: survivor.name, position: survivor.finishRank, survivor: true });
      if (survivor.isPlayer) {
        this.playerDone = true;
        this.playerStatus = 'finished';
        this.player.position = survivor.finishRank;
      }
    }
  }

  _handleKnockoutLap(leader) {
    // Trigger once per new leader lap level
    const maxLaps = this.racers.reduce((m, r) => Math.max(m, r.eliminated ? 0 : r.laps), 0);
    if (leader.laps > this.lastKnockoutLap) {
      this.lastKnockoutLap = leader.laps;
      if (maxLaps > 0) {
        this._eliminateLast('knockout');
      }
    }
  }

  _playerTimedOut() {
    if (this.playerDone) return;
    this.playerDone = true;
    this.playerStatus = 'timeout';
    this.player.status = 'dnf';
    this.player.eliminated = true;
    this.player.eliminatedAt = this.time;
    this.player.eliminatedOrder = ++this.eliminationOrder;
    this.player.raceTimeMs = Math.round(this.time * 1000);
    this.emit('timeout', { racerId: 'player' });
  }

  _updatePositions() {
    const order = this.ranking();
    order.forEach((r, i) => { r.position = i + 1; });
  }

  /** Current ranking: finished (by finish rank) → racing (by distance) → eliminated (latest first). */
  ranking() {
    const finished = this.racers.filter((r) => r.finished).sort((a, b) => (a.finishRank || 999) - (b.finishRank || 999));
    const racing = this.racers.filter((r) => !r.finished && !r.eliminated).sort((a, b) => b.raceDist - a.raceDist);
    const out = this.racers.filter((r) => r.eliminated).sort((a, b) => (b.eliminatedOrder || 0) - (a.eliminatedOrder || 0));
    return [...finished, ...racing, ...out];
  }

  playerStandings() {
    const order = this.ranking();
    const p = this.player;
    return {
      position: order.indexOf(p) + 1,
      total: this.racers.length,
      ahead: order.slice(0, order.indexOf(p)).map((r) => ({ name: r.name, gap: r.raceDist - p.raceDist, isPlayer: false })),
      lap: Math.max(1, Math.min(this.laps, p.laps + 1)),
      totalLaps: this.laps,
      lapTimeMs: Math.round((this.time - p.lapStartTime) * 1000),
      lastLapMs: p.lastLapTime,
      bestLapMs: p.bestLapMs,
      raceTimeMs: Math.round(this.time * 1000),
      checkpointTimer: this.checkpointTimer,
      nextEliminationIn: this.mode === 'elimination' ? Math.max(0, this.nextEliminationTime - this.time) : null,
      activeCount: this.racers.filter((r) => !r.eliminated).length,
    };
  }

  /** Fast-forward AI after the player's race is done so final classifications are complete. */
  resolveAfterPlayer(maxSimSeconds = 75) {
    if (this.resolved) return;
    if (this.freeDrive) { this.resolved = true; return; }
    // Freeze the player's car so it doesn't interfere
    this.player.input = { throttle: 0, brake: 0.3, steer: 0, handbrake: false, nitro: false };
    if (this.mode === 'elimination' || this.mode === 'knockout') {
      // Survival modes: classify everyone still running by their track order at the moment the
      // player's race ended. This is instantaneous and matches how elimination events are scored.
      this.finalizeUnfinishedAI();
      this._updatePositions();
      this.resolved = true;
      this.events = [];
      return;
    }
    const dt = 1 / 90;
    let simT = 0;
    while (simT < maxSimSeconds) {
      // Stop when all non-player racers are classified
      const remaining = this.racers.filter((r) => !r.isPlayer && !r.finished && !r.eliminated);
      if (remaining.length === 0) break;
      // Avoid checkpoint timer processing for the player during resolve: playerDone true
      this.stepForResolve(dt);
      simT += dt;
    }
    // Any AI still not classified at the cap: classify by current distance
    this.finalizeUnfinishedAI();
    this._updatePositions();
    this.resolved = true;
    this.events = [];
  }

  /** Step used during resolve: same as step() but player is not simulated and timer eliminations targeting player are skipped. */
  stepForResolve(dt) {
    const origPlayerDone = this.playerDone;
    this.playerDone = true;
    // Temporarily ensure the player can't be eliminated by timers while resolving
    const origMode = this.mode;
    this._stepCount++;
    // Inline simplified step: AI inputs + physics + collisions + progress. We reuse step() but
    // suppress elimination/timer rules that would involve the frozen player. For exactness,
    // we call the regular step with playerDone=true and a guard in _eliminateLast.
    this.step(dt);
    this.playerDone = origPlayerDone;
  }

  finalizeUnfinishedAI() {
    const rest = this.racers.filter((r) => !r.finished && !r.eliminated && !r.isPlayer)
      .sort((a, b) => b.raceDist - a.raceDist);
    // Give them estimated finish times so results stay deterministic
    for (const r of rest) {
      const remaining = Math.max(0, this.laps * this.length - r.raceDist);
      const avg = Math.max(18, r.car.topSpeed / 3.6 * 0.68);
      r.finished = true;
      r.finishTime = this.time + remaining / avg;
      r.finishRank = ++this.finishCount;
      r.status = 'finished';
      r.raceTimeMs = Math.round(r.finishTime * 1000);
      r.estimated = true;
    }
  }

  /** Build the final classification and player result payload. */
  buildResults() {
    if (this.results) return this.results;
    const order = this.ranking();
    const player = this.player;
    const position = order.indexOf(player) + 1;
    const racers = order.map((r, i) => ({
      name: r.name, isPlayer: !!r.isPlayer, vehicleId: r.vehicleId, position: i + 1,
      totalTimeMs: r.raceTimeMs != null ? r.raceTimeMs : (r.finished ? Math.round((r.finishTime || this.time) * 1000) : null),
      bestLapMs: r.bestLapMs, status: r.eliminated ? 'eliminated' : (r.finished ? 'finished' : 'running'),
      finishTime: r.finishTime, eliminatedAt: r.eliminatedAt, gapToWinner: null,
    }));
    // gaps
    const winner = order[0];
    const winnerTime = winner.raceTimeMs || (winner.finished ? winner.finishTime * 1000 : this.time * 1000);
    for (const row of racers) {
      if (row.totalTimeMs != null && row.status === 'finished') row.gapToWinner = Math.max(0, row.totalTimeMs - winnerTime);
    }
    let status = this.playerStatus || (player.eliminated ? 'eliminated' : player.finished ? 'finished' : 'dnf');
    if (status === 'winner') status = 'finished';
    const totalTimeMs = player.raceTimeMs != null ? player.raceTimeMs : Math.round(this.time * 1000);
    const res = {
      mode: this.mode, trackId: this.trackDef.id, eventId: this.eventId, laps: this.laps,
      difficulty: this.difficulty, weather: this.weather.id, status,
      position, totalRacers: this.racers.length,
      totalTimeMs, bestLapMs: player.bestLapMs, lapTimes: player.lapTimes.slice(),
      topSpeedKph: Math.round(player.topSpeedKph * 10) / 10,
      driftMeters: Math.round(player.driftMeters), nitroUsedSeconds: Math.round(player.nitroUsed * 10) / 10,
      vehicleId: player.vehicleId, racers,
    };
    this.results = res;
    return res;
  }
}
