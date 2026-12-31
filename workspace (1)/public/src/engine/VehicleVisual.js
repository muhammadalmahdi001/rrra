// APEX VELOCITY — Vehicle visuals: wraps CarModel with pose, wheels, lights, deformation & LOD.
import * as THREE from 'three';
import {
  buildCarVisual, buildCarLOD, setHeadlights, setBrakeLights, deformBody, disposeCarVisual,
} from './CarModel.js';
import { VEHICLE_BY_ID } from '../../../shared/catalog.js';

export class VehicleVisual {
  constructor(vehicleDef, customization = {}, { lod = false, shadows = true } = {}) {
    this.vehicleDef = vehicleDef;
    this.lod = lod;
    this.shadows = shadows;
    this.wheels = [];
    this._spin = 0;
    this._steer = 0;
    this._braking = false;
    this._headlights = true;
    this._lastDeform = 0;
    this.build(customization);
  }

  build(customization) {
    this.disposeVisual();
    const def = this.vehicleDef;
    const opts = { shadows: this.shadows };
    if (this.lod) {
      const { lod, high } = buildCarLOD(def, customization, opts);
      this.group = lod; this.high = high;
      this.ud = high.userData;
    } else {
      const vis = buildCarVisual(def, customization, opts);
      this.group = vis; this.high = vis;
      this.ud = vis.userData;
    }
    this._collectWheels();
    setHeadlights(this.high, this._headlights);
  }

  _collectWheels() {
    this.wheels = [];
    // Works for both high models and LOD clones: find pivots that directly own a 'wheel_tire' mesh.
    const levels = this.lod ? [this.high, this.group.children[1], this.group.children[2]] : [this.high];
    this.wheelSets = [];
    for (const lvl of levels) {
      if (!lvl) continue;
      const set = [];
      lvl.traverse((o) => {
        if (!o.children || !o.children.length) return;
        const hasTire = o.children.some((c) => c.name === 'wheel_tire');
        if (hasTire) {
          const spin = o.children.find((c) => c.isGroup && !c.isMesh);
          set.push({ pivot: o, spin: spin || o, front: o.position.z > 0, side: Math.sign(o.position.x) || 1 });
        }
      });
      this.wheelSets.push(set);
    }
    if (!this.lod) this.wheels = this.wheelSets[0] || [];
  }

  setPosition(x, y, z, yaw) {
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
  }

  /** Per-frame visual update. */
  update(dt, s) {
    const g = this.group;
    g.position.set(s.x, s.y, s.z);
    g.rotation.y = s.yaw;

    // body roll / pitch (visual only, on the body group so wheels stay planted)
    const body = this.ud?.bodyGroup;
    const speedN = Math.min(1, (s.speed || 0) / 85);
    const targetRoll = -(s.roll || 0) * 0.55 - (s.steer || 0) * speedN * 0.06;
    // Nose lifts under acceleration and dives under braking.
    const accel = dt > 0 ? ((s.speed || 0) - (this._lastSpeed ?? s.speed ?? 0)) / dt : 0;
    this._lastSpeed = s.speed || 0;
    const targetPitch = (s.pitch || 0) * 0.5 - THREE.MathUtils.clamp(accel * 0.003, -0.045, 0.035);
    this._roll = (this._roll || 0) + (targetRoll - (this._roll || 0)) * Math.min(1, dt * 7);
    this._pitch = (this._pitch || 0) + (targetPitch - (this._pitch || 0)) * Math.min(1, dt * 6);
    if (body) { body.rotation.z = this._roll; body.rotation.x = this._pitch; }

    // wheels: spin & steer
    const wheelR = (this.ud?.dims?.wheelR) || 0.34;
    const spinDelta = ((s.speed || 0) / wheelR) * dt + (s.wheelSlip || 0) * dt * 0.8;
    this._spin += spinDelta;
    const steerTarget = (s.steerAngle || 0) * 0.85;
    this._steer += (steerTarget - this._steer) * Math.min(1, dt * 12);
    const sets = this.lod ? this.wheelSets : [this.wheels];
    for (const set of sets) {
      for (const w of set) {
        if (w.spin) w.spin.rotation.x = this._spin;
        if (w.front) w.pivot.rotation.y = this._steer;
      }
    }
    // brake lights
    const braking = !!s.braking;
    if (braking !== this._braking) { this._braking = braking; setBrakeLights(this.high, braking); }
    // headlights
    if (s.headlights != null && s.headlights !== this._headlights) {
      this._headlights = s.headlights; setHeadlights(this.high, s.headlights);
    }
  }

  onWallHit(strength, side, bodyZ) {
    if (this.lod) return;
    deformBody(this.high, side, strength, bodyZ);
  }

  setHeadlights(on) { this._headlights = on; setHeadlights(this.high, on); }

  disposeVisual() {
    if (this.group) {
      this.group.parent?.remove(this.group);
      disposeCarVisual(this.high || this.group);
      // LOD clones share geometry/materials with high; just remove them.
      if (this.lod) { try { this.group.removeFromParent(); } catch { /* ignore */ } }
      this.group = null; this.high = null;
    }
    this.wheels = []; this.wheelSets = [];
  }

  dispose() { this.disposeVisual(); }
}

/** Convenience: create a standalone showroom/garage car from a store setup object. */
export function makeCarFromSetup(setup, opts = {}) {
  const def = VEHICLE_BY_ID[setup.vehicleId];
  if (!def) return null;
  return new VehicleVisual(def, {
    paint: setup.paint, finish: setup.finish, rimColor: setup.rimColor, caliperColor: setup.caliperColor, stripes: setup.stripes,
  }, opts);
}
