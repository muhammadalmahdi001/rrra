// APEX VELOCITY — Weather, speed streaks, sparks, tyre smoke and ambient particle effects.
import * as THREE from 'three';

const POINT_VERT = /* glsl */`
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  uniform float uScale;
  void main() {
    vAlpha = aAlpha; vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(0.5, -mv.z), 1.0, 220.0);
    gl_Position = projectionMatrix * mv;
  }
`;
const POINT_FRAG = /* glsl */`
  varying float vAlpha;
  varying vec3 vColor;
  uniform float uSoft;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c) * 2.0;
    float a = smoothstep(1.0, uSoft, d);
    if (a <= 0.001) discard;
    gl_FragColor = vec4(vColor, vAlpha * a);
  }
`;

class PointPool {
  constructor(scene, max, { blending = THREE.NormalBlending, soft = 0.15, depthWrite = false } = {}) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.data = new Array(max);
    for (let i = 0; i < max; i++) { this.pos[i * 3 + 1] = -9999; this.data[i] = { life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, size0: 1, size1: 1, r: 1, g: 1, b: 1, a0: 1, drag: 0.9, grav: 0, fade: 1 }; }
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    this.material = new THREE.ShaderMaterial({
      vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
      uniforms: { uScale: { value: 420 * Math.min(window.devicePixelRatio || 1, 2) }, uSoft: { value: soft } },
      transparent: true, depthWrite, blending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);
    this.geo = geo;
  }

  spawn(x, y, z, opts = {}) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    const d = this.data[i];
    d.life = d.maxLife = opts.life || 0.6;
    d.vx = opts.vx || 0; d.vy = opts.vy || 0; d.vz = opts.vz || 0;
    d.size0 = opts.size0 || 1; d.size1 = opts.size1 != null ? opts.size1 : d.size0;
    d.a0 = opts.alpha != null ? opts.alpha : 1;
    d.drag = opts.drag != null ? opts.drag : 0.92;
    d.grav = opts.grav || 0;
    d.fade = opts.fade != null ? opts.fade : 1;
    const c = opts.color || { r: 1, g: 1, b: 1 };
    d.r = c.r; d.g = c.g; d.b = c.b;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.col[i * 3] = d.r; this.col[i * 3 + 1] = d.g; this.col[i * 3 + 2] = d.b;
    this.size[i] = d.size0; this.alpha[i] = d.a0;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      const d = this.data[i];
      if (d.life <= 0) continue;
      any = true;
      d.life -= dt;
      if (d.life <= 0) { this.alpha[i] = 0; this.pos[i * 3 + 1] = -9999; continue; }
      const k = 1 - d.life / d.maxLife; // 0→1
      const dragF = Math.pow(d.drag, dt * 60);
      d.vx *= dragF; d.vz *= dragF; d.vy = d.vy * dragF + d.grav * dt;
      this.pos[i * 3] += d.vx * dt; this.pos[i * 3 + 1] += d.vy * dt; this.pos[i * 3 + 2] += d.vz * dt;
      this.size[i] = d.size0 + (d.size1 - d.size0) * k;
      this.alpha[i] = d.a0 * Math.pow(1 - k, d.fade);
    }
    if (any) {
      this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; this.aAlpha.needsUpdate = true;
    }
  }

  dispose() { this.points.parent?.remove(this.points); this.geo.dispose(); this.material.dispose(); }
}

export class ParticleFX {
  constructor(scene, camera, qualityId = 'high') {
    this.scene = scene;
    this.camera = camera;
    this.scale = qualityId === 'low' ? 0.45 : qualityId === 'medium' ? 0.75 : qualityId === 'ultra' ? 1.35 : 1.0;
    this.smoke = new PointPool(scene, Math.round(260 * Math.min(1.2, this.scale + 0.2)), { soft: 0.05 });
    this.sparks = new PointPool(scene, Math.round(260 * Math.min(1.2, this.scale + 0.2)), { blending: THREE.AdditiveBlending, soft: 0.35 });
    this.weatherId = null;
    this.envId = null;
    this.rain = null; this.snow = null; this.dust = null; this.streaks = null;
    this.flashLightning = 0;
    this._tmp = new THREE.Vector3(); this._fwd = new THREE.Vector3(); this._side = new THREE.Vector3();
  }

  setEnvironment(envId, weatherId) {
    if (this.envId === envId && this.weatherId === weatherId) return;
    this.envId = envId; this.weatherId = weatherId;
    this._disposeWeather();
    this._buildWeather();
  }

  _disposeWeather() {
    for (const key of ['rain', 'snow', 'dust', 'streaks']) {
      const w = this[key];
      if (!w) continue;
      this.scene.remove(w.obj);
      w.obj.geometry.dispose();
      if (w.obj.material.dispose) w.obj.material.dispose();
      if (w.tex) w.tex.dispose();
      this[key] = null;
    }
  }

  _buildWeather() {
    const weather = this.weatherId;
    const env = this.envId;
    const wind = env === 'alpine' ? 4 : env === 'desert' ? 7 : 2.5;
    if (weather === 'rain' || weather === 'storm') {
      const heavy = weather === 'storm';
      const N = Math.round((heavy ? 2600 : 1700) * this.scale);
      const pos = new Float32Array(N * 6);
      const drops = new Float32Array(N * 4); // x,y,z relative, speed
      for (let i = 0; i < N; i++) {
        drops[i * 4] = (Math.random() - 0.5) * 56;
        drops[i * 4 + 1] = Math.random() * 26;
        drops[i * 4 + 2] = (Math.random() - 0.5) * 56;
        drops[i * 4 + 3] = (heavy ? 34 : 27) + Math.random() * 8;
      }
      const geo = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(0xa9c4e6), transparent: true, opacity: heavy ? 0.42 : 0.32, depthWrite: false, blending: THREE.AdditiveBlending });
      const obj = new THREE.LineSegments(geo, mat);
      obj.frustumCulled = false; obj.renderOrder = 20;
      this.scene.add(obj);
      this.rain = { obj, attr, drops, N, wind, heavy };
    } else if (weather === 'snow') {
      const N = Math.round(1500 * this.scale);
      const pos = new Float32Array(N * 3);
      const data = new Float32Array(N * 4);
      for (let i = 0; i < N; i++) {
        data[i * 4] = (Math.random() - 0.5) * 50;
        data[i * 4 + 1] = Math.random() * 20;
        data[i * 4 + 2] = (Math.random() - 0.5) * 50;
        data[i * 4 + 3] = 2.2 + Math.random() * 2.8;
      }
      const geo = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      // round soft sprite texture
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
      const tex = new THREE.CanvasTexture(c);
      const mat = new THREE.PointsMaterial({ size: 0.16, map: tex, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true, color: 0xffffff });
      const obj = new THREE.Points(geo, mat);
      obj.frustumCulled = false; obj.renderOrder = 20;
      this.scene.add(obj);
      this.snow = { obj, attr, data, N, tex, wind };
    }
    // Ambient dust for desert / pollen for coast/circuit
    if (env === 'desert' || env === 'coast') {
      const N = Math.round((env === 'desert' ? 420 : 160) * this.scale);
      const pos = new Float32Array(N * 3);
      const data = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        data[i * 3] = (Math.random() - 0.5) * 44; data[i * 3 + 1] = 0.2 + Math.random() * 9; data[i * 3 + 2] = (Math.random() - 0.5) * 44;
      }
      const geo = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      const col = env === 'desert' ? 0xd9a06a : 0xfff0d0;
      const mat = new THREE.PointsMaterial({ color: col, size: env === 'desert' ? 0.11 : 0.06, transparent: true, opacity: env === 'desert' ? 0.5 : 0.35, depthWrite: false, sizeAttenuation: true });
      const obj = new THREE.Points(geo, mat); obj.frustumCulled = false;
      this.scene.add(obj);
      this.dust = { obj, attr, data, N, phase: Math.random() * 100 };
    }
    // Speed streaks (always available; visible at speed / boost)
    {
      const N = Math.round(110 * Math.min(1.2, this.scale + 0.1));
      const pos = new Float32Array(N * 6);
      const col = new Float32Array(N * 6);
      const data = new Float32Array(N * 3); // lateral x, y, dist
      for (let i = 0; i < N; i++) {
        data[i * 3] = (Math.random() - 0.5) * 2; data[i * 3 + 1] = (Math.random() - 0.5) * 1.2; data[i * 3 + 2] = 6 + Math.random() * 54;
      }
      const geo = new THREE.BufferGeometry();
      const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
      const aCol = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', aPos); geo.setAttribute('color', aCol);
      const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending });
      const obj = new THREE.LineSegments(geo, mat); obj.frustumCulled = false; obj.renderOrder = 15;
      this.scene.add(obj);
      this.streaks = { obj, aPos, aCol, pos, col, data, N, opacity: 0 };
    }
  }

  spawnSparks(pos, count = 10, dir = null, color = { r: 1.0, g: 0.72, b: 0.25 }, speed = 7) {
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, up = Math.random() * 0.8 + 0.15;
      const s = speed * (0.35 + Math.random() * 0.9);
      const vx = Math.cos(a) * s * (1 - up * 0.5) + (dir ? dir.x * speed * 0.5 : 0);
      const vz = Math.sin(a) * s * (1 - up * 0.5) + (dir ? dir.z * speed * 0.5 : 0);
      const vy = (up + (dir ? dir.y * 0.4 : 0)) * s;
      c.setRGB(color.r * (0.8 + Math.random() * 0.5), color.g * (0.8 + Math.random() * 0.5), color.b * (0.8 + Math.random() * 0.5));
      this.sparks.spawn(pos.x + (Math.random() - 0.5) * 0.4, pos.y + Math.random() * 0.3, pos.z + (Math.random() - 0.5) * 0.4, {
        life: 0.28 + Math.random() * 0.45, size0: 0.24 + Math.random() * 0.25, size1: 0.02, alpha: 1, color: c, vx, vy, vz, drag: 0.93, grav: -11, fade: 0.6,
      });
    }
  }

  spawnSmoke(pos, { count = 3, color = { r: 0.72, g: 0.73, b: 0.76 }, size = 0.5, alpha = 0.34, vx = 0, vy = 0.8, vz = 0, life = 0.9, grow = 2.2 } = {}) {
    for (let i = 0; i < count; i++) {
      this.smoke.spawn(pos.x + (Math.random() - 0.5) * 0.35, pos.y + Math.random() * 0.2, pos.z + (Math.random() - 0.5) * 0.35, {
        life: life * (0.7 + Math.random() * 0.6), size0: size * (0.6 + Math.random() * 0.5), size1: size * grow,
        alpha: alpha * (0.75 + Math.random() * 0.35), color, vx: vx + (Math.random() - 0.5) * 0.9, vy: vy + Math.random() * 0.5, vz: vz + (Math.random() - 0.5) * 0.9, drag: 0.94, fade: 1.2,
      });
    }
  }

  spawnFire(pos, { count = 2, vx = 0, vy = 0.5, vz = 0, boost = false } = {}) {
    for (let i = 0; i < count; i++) {
      const hot = Math.random();
      const col = boost ? { r: 0.55, g: 0.8 + hot * 0.2, b: 1.0 } : { r: 1.0, g: 0.45 + hot * 0.4, b: 0.1 + hot * 0.2 };
      this.sparks.spawn(pos.x + (Math.random() - 0.5) * 0.25, pos.y + (Math.random() - 0.5) * 0.1, pos.z + (Math.random() - 0.5) * 0.25, {
        life: 0.18 + Math.random() * 0.2, size0: 0.28 + hot * 0.3, size1: 0.03, alpha: 0.95, color: col,
        vx: vx + (Math.random() - 0.5) * 0.7, vy: vy + (Math.random() - 0.5) * 0.5, vz: vz + (Math.random() - 0.5) * 0.7, drag: 0.9, grav: 0.5, fade: 0.8,
      });
    }
  }

  burstRGBElimination(pos) {
    const cols = [{ r: 1, g: 0.25, b: 0.3 }, { r: 1, g: 0.8, b: 0.2 }, { r: 0.3, g: 0.8, b: 1 }];
    for (let k = 0; k < 4; k++) this.spawnSparks(pos, 16, { x: 0, y: 0.3, z: 0 }, cols[k % 3], 10);
  }

  /** Update weather and ambient effects. */
  update(dt, elapsed, ctx = {}) {
    const cam = this.camera;
    const cp = cam.position;
    // rain
    if (this.rain) {
      const { attr, drops, N, wind, heavy } = this.rain;
      const arr = attr.array;
      const camX = cp.x, camY = cp.y, camZ = cp.z;
      for (let i = 0; i < N; i++) {
        let x = drops[i * 4], y = drops[i * 4 + 1], z = drops[i * 4 + 2];
        const sp = drops[i * 4 + 3];
        y -= sp * dt; x += wind * dt * 0.45; z += wind * dt * 0.2;
        if (y < -4) { y += 26; x = (Math.random() - 0.5) * 56; z = (Math.random() - 0.5) * 56; }
        if (x > 28) x -= 56; else if (x < -28) x += 56;
        if (z > 28) z -= 56; else if (z < -28) z += 56;
        drops[i * 4] = x; drops[i * 4 + 1] = y; drops[i * 4 + 2] = z;
        const wx = camX + x, wy = camY - 6 + y, wz = camZ + z;
        const len = heavy ? 0.95 : 0.7;
        arr[i * 6] = wx; arr[i * 6 + 1] = wy; arr[i * 6 + 2] = wz;
        arr[i * 6 + 3] = wx + wind * 0.02; arr[i * 6 + 4] = wy + len * 1.8; arr[i * 6 + 5] = wz + wind * 0.008;
      }
      attr.needsUpdate = true;
      this.rain.obj.material.opacity = (heavy ? 0.4 : 0.3) + this.flashLightning * 0.25;
    }
    // snow
    if (this.snow) {
      const { attr, data, N, wind } = this.snow;
      const arr = attr.array;
      for (let i = 0; i < N; i++) {
        let x = data[i * 4], y = data[i * 4 + 1], z = data[i * 4 + 2];
        const sp = data[i * 4 + 3];
        y -= sp * dt;
        x += Math.sin(elapsed * 0.9 + i * 0.7) * 0.55 * dt + wind * 0.25 * dt;
        z += Math.cos(elapsed * 0.7 + i * 1.3) * 0.45 * dt;
        if (y < -3) { y += 20; x = (Math.random() - 0.5) * 50; z = (Math.random() - 0.5) * 50; }
        if (x > 25) x -= 50; else if (x < -25) x += 50;
        if (z > 25) z -= 50; else if (z < -25) z += 50;
        data[i * 4] = x; data[i * 4 + 1] = y; data[i * 4 + 2] = z;
        arr[i * 3] = cp.x + x; arr[i * 3 + 1] = cp.y - 5 + y; arr[i * 3 + 2] = cp.z + z;
      }
      attr.needsUpdate = true;
    }
    // ambient dust
    if (this.dust) {
      const { attr, data, N, phase } = this.dust;
      const arr = attr.array;
      for (let i = 0; i < N; i++) {
        let x = data[i * 3] + Math.sin(elapsed * 0.3 + i * 0.5 + phase) * 0.02 * dt * 60 * 0.4;
        let y = data[i * 3 + 1] + Math.sin(elapsed * 0.5 + i) * 0.004;
        const z = data[i * 3 + 2];
        arr[i * 3] = cp.x + x; arr[i * 3 + 1] = cp.y - 5 + y + (i % 5); arr[i * 3 + 2] = cp.z + z;
      }
      attr.needsUpdate = true;
    }
    // speed streaks
    if (this.streaks) {
      const st = this.streaks;
      const speedKph = ctx.speedKph || 0;
      const boosting = !!ctx.boosting;
      const targetOp = boosting ? 0.5 : Math.max(0, (speedKph - 190) / 320) * 0.38;
      st.opacity += (targetOp - st.opacity) * Math.min(1, dt * 4);
      st.obj.material.opacity = st.opacity;
      if (st.opacity > 0.01) {
        cam.getWorldDirection(this._fwd);
        this._side.set(-this._fwd.z, 0, this._fwd.x).normalize();
        const camPos = cp;
        const speed = Math.max(20, speedKph / 3.6);
        const len = 0.8 + speed * 0.035 + (boosting ? 1.5 : 0);
        for (let i = 0; i < st.N; i++) {
          let latX = st.data[i * 3], latY = st.data[i * 3 + 1], dist = st.data[i * 3 + 2];
          dist -= speed * dt * 1.5;
          if (dist < 4) {
            dist = 46 + Math.random() * 24;
            const ang = Math.random() * Math.PI * 2, rad = 2.5 + Math.random() * 10;
            latX = Math.cos(ang) * rad; latY = Math.sin(ang) * rad * 1.6;
          }
          st.data[i * 3] = latX; st.data[i * 3 + 1] = latY; st.data[i * 3 + 2] = dist;
          const bx = camPos.x + this._fwd.x * dist + this._side.x * latX;
          const by = camPos.y + this._fwd.y * dist + 1.2 + latY;
          const bz = camPos.z + this._fwd.z * dist + this._side.z * latX;
          st.pos[i * 6] = bx; st.pos[i * 6 + 1] = by; st.pos[i * 6 + 2] = bz;
          st.pos[i * 6 + 3] = bx + this._fwd.x * len; st.pos[i * 6 + 4] = by + this._fwd.y * len; st.pos[i * 6 + 5] = bz + this._fwd.z * len;
          const fade = Math.min(1, (dist - 4) / 16) * st.opacity * 1.6;
          const r = boosting ? 0.55 : 0.85, g = boosting ? 0.85 : 0.92, b = 1.0;
          st.col[i * 6] = r * fade; st.col[i * 6 + 1] = g * fade; st.col[i * 6 + 2] = b * fade;
          st.col[i * 6 + 3] = r * fade * 0.1; st.col[i * 6 + 4] = g * fade * 0.1; st.col[i * 6 + 5] = b * fade * 0.1;
        }
        st.aPos.needsUpdate = true; st.aCol.needsUpdate = true;
      }
    }
    this.smoke.update(dt);
    this.sparks.update(dt);
  }

  dispose() {
    this._disposeWeather();
    this.smoke.dispose();
    this.sparks.dispose();
  }
}
