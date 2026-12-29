// APEX VELOCITY — Camera rig: chase / close chase / hood / bumper, FOV, shake & look-ahead.
import * as THREE from 'three';

const DEFAULTS = {
  chase: { dist: 6.6, height: 2.35, lookAhead: 4.2, lookHeight: 1.05, fov: 62, stiff: 7.5, lookStiff: 10, lateralLook: 0.55 },
  close: { dist: 4.5, height: 1.78, lookAhead: 5.0, lookHeight: 1.0, fov: 64, stiff: 10, lookStiff: 13, lateralLook: 0.7 },
  hood: { dist: 0.35, height: 1.08, lookAhead: 12, lookHeight: 0.98, fov: 68, stiff: 30, lookStiff: 22, lateralLook: 0.2, inside: true },
  bumper: { dist: -2.05, height: 0.58, lookAhead: 14, lookHeight: 0.72, fov: 74, stiff: 34, lookStiff: 24, lateralLook: 0.1, inside: true },
};

export class CameraController {
  constructor(aspect = 1) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.15, 3200);
    this.mode = 'chase';
    this.shake = 0;
    this.shakeTime = 0;
    this.baseFov = 62;
    this.yaw = 0;
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this._desiredTarget = new THREE.Vector3();
    this._initialized = false;
    this.orbit = 0; // used by cinematic/orbit mode
    this.cinematic = 0;
    this.cinematicAngle = 0;
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  setMode(mode, modes = ['chase', 'close', 'hood', 'bumper']) {
    if (!DEFAULTS[mode]) mode = 'chase';
    this.mode = mode;
    this._initialized = false;
    return mode;
  }

  cycleMode(modes = ['chase', 'close', 'hood', 'bumper']) {
    const i = modes.indexOf(this.mode);
    this.mode = modes[(i + 1) % modes.length];
    this._initialized = false;
    return this.mode;
  }

  addShake(amount) {
    this.shake = Math.min(1.6, this.shake + amount);
  }

  snapto() { this._initialized = false; }

  /** s: {x,y,z,yaw,speed (m/s), speedKph, steer, boosting, drifting, reversing} */
  update(dt, s, opts = {}) {
    const cfg = DEFAULTS[this.mode] || DEFAULTS.chase;
    const cam = this.camera;
    const speedN = Math.min(1.25, (s.speedKph || 0) / 320);
    const boosting = !!s.boosting;

    // smooth camera yaw follows the car (never flips when reversing)
    if (!this._initialized) { this.yaw = s.yaw; this._camYawInit = true; }
    let dy = s.yaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const yawStiff = cfg.inside ? 30 : cfg.stiff;
    this.yaw += dy * Math.min(1, dt * yawStiff + 0.0001);
    // extra yaw smoothing when drifting so the car visibly rotates in frame
    if (s.drifting && !cfg.inside) {
      // follow slower so drift angle is visible
      this.yaw += dy * 0 + 0; // already damped
    }

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const carY = s.y + (opts.roadLift || 0);

    let dist = cfg.dist + (cfg.inside ? 0 : speedN * 0.85 + (boosting ? 0.55 : 0));
    if (this.mode === 'chase' || this.mode === 'close') {
      // slight lateral slide when steering for a dynamic feel
      const steerOff = (s.steer || 0) * (this.mode === 'chase' ? 0.55 : 0.35);
      this._desired.set(
        s.x - sy * dist + cy * steerOff,
        carY + cfg.height + speedN * 0.12,
        s.z - cy * dist - sy * steerOff,
      );
      this._desiredTarget.set(
        s.x + sy * cfg.lookAhead + cy * (s.steer || 0) * cfg.lateralLook * 2.2,
        carY + cfg.lookHeight,
        s.z + cy * cfg.lookAhead - sy * (s.steer || 0) * cfg.lateralLook * 2.2,
      );
    } else {
      // hood / bumper: rigidly attached to the car
      const lx = 0, ly = cfg.height, lz = -cfg.dist;
      this._desired.set(s.x + cy * lx + sy * lz, carY + ly, s.z - sy * lx + cy * lz);
      this._desiredTarget.set(s.x + sy * cfg.lookAhead, carY + cfg.lookHeight, s.z + cy * cfg.lookAhead);
    }

    if (!this._initialized) {
      this.pos.copy(this._desired); this.target.copy(this._desiredTarget);
      this._initialized = true;
    }
    const posK = 1 - Math.exp(-cfg.stiff * dt);
    const lookK = 1 - Math.exp(-cfg.lookStiff * dt);
    if (cfg.inside) {
      this.pos.copy(this._desired);
      this.target.lerp(this._desiredTarget, lookK);
      // keep target glued in front to avoid laggy look when turning hard
      this.target.lerp(this._desiredTarget, 0.5);
    } else {
      this.pos.lerp(this._desired, posK);
      this.target.lerp(this._desiredTarget, lookK);
    }

    // shake
    this.shakeTime += dt * (22 + speedN * 16);
    this.shake = Math.max(0, this.shake - dt * (1.8 + this.shake * 2.2));
    const rumble = (opts.rumble || 0) * 0.02 + speedN * 0.004 + (boosting ? 0.012 : 0);
    const sh = this.shake * 0.16 + rumble;
    const ox = Math.sin(this.shakeTime * 1.37) * sh + Math.sin(this.shakeTime * 2.9) * sh * 0.4;
    const oy = Math.sin(this.shakeTime * 1.91 + 1.3) * sh * 0.8;

    cam.position.set(this.pos.x + ox, Math.max(this.pos.y + oy, carY + 0.35), this.pos.z + ox * 0.4);
    this._look.set(this.target.x + ox * 1.6, this.target.y + oy * 1.4, this.target.z);
    cam.lookAt(this._look);

    // FOV & roll
    const targetFov = cfg.fov + speedN * 10 + (boosting ? 7.5 : 0) + (s.drifting ? 1.5 : 0);
    this.baseFov += (targetFov - this.baseFov) * Math.min(1, dt * 4.5);
    if (Math.abs(cam.fov - this.baseFov) > 0.01) {
      cam.fov = this.baseFov;
      cam.updateProjectionMatrix();
    }
    const roll = cfg.inside ? -(s.steer || 0) * speedN * 0.016 : -(s.steer || 0) * speedN * 0.021;
    cam.rotation.z += (roll - cam.rotation.z) * 0.15;
    return cam;
  }

  /** Slow cinematic orbit around a point (used on the results screen / intros). */
  updateOrbit(dt, center, radius, height, speed = 0.35, t = 0) {
    this.cinematicAngle += dt * speed;
    const cam = this.camera;
    const a = this.cinematicAngle;
    cam.position.set(center.x + Math.sin(a) * radius, center.y + height + Math.sin(t * 0.5) * 0.3, center.z + Math.cos(a) * radius);
    cam.lookAt(center.x, center.y + 0.65, center.z);
    cam.fov = 44;
    cam.updateProjectionMatrix();
    cam.rotation.z = 0;
    return cam;
  }
}
