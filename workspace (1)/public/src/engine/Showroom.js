// APEX VELOCITY — Interactive 3D garage showroom (turntable, studio lighting, orbit drag, zoom).
import * as THREE from 'three';
import { getEnvConfig, buildSkyDome, createEnvMap } from './Environment.js';
import { VehicleVisual } from './VehicleVisual.js';
import { VEHICLE_BY_ID } from '../../../shared/catalog.js';

export class Showroom {
  constructor(pipeline) {
    this.pipeline = pipeline;
    this.renderer = pipeline.renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    this.car = null;
    this.carSetup = null;
    this.angle = 0.6;
    this.targetAngle = 0.6;
    this.autoRotate = true;
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.heightOffset = 0;
    this.dragging = false;
    this.dragX = 0;
    this.idleTime = 0;
    this.time = 0;
    this.active = false;
    this._bound = false;
    this.bgColor = new THREE.Color('#05070d');

    const cfg = getEnvConfig('showroom', 'clear');
    this.cfg = cfg;
    this.envMap = createEnvMap(this.renderer, cfg, 256);
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = cfg.envIntensity;
    this.scene.background = new THREE.Color(cfg.bottom);
    this.scene.fog = new THREE.FogExp2(new THREE.Color('#05070d'), 0.022);

    // ---- Lights ----
    this.hemi = new THREE.HemisphereLight(new THREE.Color(cfg.hemiSky), new THREE.Color(cfg.hemiGround), 0.9);
    this.scene.add(this.hemi);
    this.key = new THREE.SpotLight(0xfff4e2, 220, 40, 0.62, 0.55, 1.4);
    this.key.position.set(4.5, 8.5, 6.0);
    this.key.target.position.set(0, 0.6, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.02;
    this.key.shadow.camera.near = 1; this.key.shadow.camera.far = 30;
    this.scene.add(this.key, this.key.target);
    this.fill = new THREE.SpotLight(0x8fc4ff, 95, 36, 0.7, 0.7, 1.5);
    this.fill.position.set(-6.5, 5.0, 3.0);
    this.fill.target.position.set(0, 0.6, 0);
    this.scene.add(this.fill, this.fill.target);
    this.rim = new THREE.SpotLight(0x00e5ff, 130, 36, 0.6, 0.6, 1.4);
    this.rim.position.set(-2.5, 3.6, -7.5);
    this.rim.target.position.set(0, 0.8, 0);
    this.scene.add(this.rim, this.rim.target);
    this.rim2 = new THREE.SpotLight(0xff7a18, 80, 36, 0.6, 0.6, 1.4);
    this.rim2.position.set(6.0, 2.4, -6.0);
    this.rim2.target.position.set(0, 0.8, 0);
    this.scene.add(this.rim2, this.rim2.target);

    // ---- Studio set ----
    const floorMat = new THREE.MeshPhysicalMaterial({
      color: 0x07090f, roughness: 0.16, metalness: 0.72, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.1,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(26, 64), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0; floor.receiveShadow = true;
    this.scene.add(floor);

    // Turntable platform
    this.platform = new THREE.Group();
    this.scene.add(this.platform);
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(3.35, 3.5, 0.16, 64),
      new THREE.MeshPhysicalMaterial({ color: 0x0c1018, roughness: 0.22, metalness: 0.65, clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.0 }),
    );
    deck.position.y = 0.08; deck.receiveShadow = true;
    this.platform.add(deck);
    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.43, 0.045, 10, 96),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#00e5ff').multiplyScalar(1.9), toneMapped: false }),
    );
    rimRing.rotation.x = Math.PI / 2; rimRing.position.y = 0.15;
    this.platform.add(rimRing);
    this.rimRing = rimRing;
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.018, 8, 96),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(0.5), toneMapped: false, transparent: true, opacity: 0.45 }),
    );
    innerRing.rotation.x = Math.PI / 2; innerRing.position.y = 0.165;
    this.platform.add(innerRing);

    // Floor grid rings
    for (let k = 0; k < 3; k++) {
      const r = 4.4 + k * 1.5;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r, r + 0.025, 96),
        new THREE.MeshBasicMaterial({ color: 0x1e2c42, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01;
      this.scene.add(ring);
    }

    // Back columns + neon frames
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const rad = 12.5;
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 9, 0.55),
        new THREE.MeshStandardMaterial({ color: 0x141a26, roughness: 0.45, metalness: 0.6 }),
      );
      col.position.set(Math.cos(ang) * rad, 4.5, Math.sin(ang) * rad);
      this.scene.add(col);
      const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? '#00e5ff' : '#ff7a18').multiplyScalar(1.8), toneMapped: false });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 5.5, 0.09), stripMat);
      strip.position.set(Math.cos(ang) * (rad - 0.33), 4.2, Math.sin(ang) * (rad - 0.33));
      this.scene.add(strip);
    }

    // Big halo behind the car
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(5.4, 0.07, 10, 120),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#3a86ff').multiplyScalar(1.5), toneMapped: false }),
    );
    halo.position.set(0, 4.6, -9.5);
    this.scene.add(halo);
    this.halo = halo;

    // "APEX" wall sign
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1024, 256);
    ctx.font = '900 190px Orbitron, Arial Black, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const grd = ctx.createLinearGradient(0, 20, 0, 230);
    grd.addColorStop(0, '#f8fafc'); grd.addColorStop(0.55, '#9dd7ff'); grd.addColorStop(1, '#1e5bff');
    ctx.fillStyle = grd; ctx.fillText('APEX', 512, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 1.9), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, opacity: 0.82 }));
    sign.position.set(0, 8.2, -11.5);
    this.scene.add(sign);

    // Sky dome for subtle ambience
    this.sky = buildSkyDome(cfg);
    this.sky.scale.setScalar(0.12);
    this.scene.add(this.sky);

    this.camera.position.set(0, 2.2, 8.5);
  }

  attachControls(dom) {
    if (this._bound) return;
    this._bound = true;
    this._dom = dom;
    this._onDown = (e) => {
      if (!this.active) return;
      this.dragging = true; this.dragX = e.clientX; this.idleTime = 0;
      this.autoRotate = false;
      try { dom.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    this._onMove = (e) => {
      if (!this.dragging || !this.active) return;
      const dx = e.clientX - this.dragX; this.dragX = e.clientX;
      this.targetAngle -= dx * 0.008;
      this.idleTime = 0;
    };
    this._onUp = (e) => {
      this.dragging = false;
      try { dom.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    this._onWheel = (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.targetZoom = Math.max(0.78, Math.min(1.45, this.targetZoom + Math.sign(e.deltaY) * 0.06));
    };
    dom.addEventListener('pointerdown', this._onDown);
    dom.addEventListener('pointermove', this._onMove);
    dom.addEventListener('pointerup', this._onUp);
    dom.addEventListener('pointercancel', this._onUp);
    dom.addEventListener('wheel', this._onWheel, { passive: false });
  }

  setActive(v) {
    this.active = v;
    if (!v) this.dragging = false;
    if (v) this.idleTime = 0;
  }

  setCar(setup) {
    if (!setup) return;
    const key = `${setup.vehicleId}|${setup.paint}|${setup.finish}|${setup.rimColor}|${setup.caliperColor}|${setup.stripes}`;
    if (this.carSetup === key) return;
    this.carSetup = key;
    if (this.car) { this.car.disposeVisual(); this.car = null; }
    const def = VEHICLE_BY_ID[setup.vehicleId];
    if (!def) return;
    const car = new VehicleVisual(def, {
      paint: setup.paint, finish: setup.finish, rimColor: setup.rimColor, caliperColor: setup.caliperColor, stripes: setup.stripes,
    }, { lod: false, shadows: true });
    car.group.position.y = 0.17;
    this.platform.add(car.group);
    car.setHeadlights(true);
    this.car = car;
    // paint-synced rim light accent
    try {
      this.rim.color.set(def.accent || '#00e5ff');
    } catch { /* ignore */ }
  }

  resize(w, h) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.time += dt;
    this.idleTime += dt;
    if (!this.dragging && this.idleTime > 3.0) this.autoRotate = true;
    if (this.autoRotate) this.targetAngle += dt * 0.22;
    this.angle += (this.targetAngle - this.angle) * Math.min(1, dt * 6);
    this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 5);
    this.platform.rotation.y = this.angle;
    const dist = 8.4 * this.zoom;
    const camY = 2.0 + Math.sin(this.time * 0.35) * 0.12;
    this.camera.position.set(Math.sin(this.time * 0.12) * 0.5, camY, dist);
    this.camera.lookAt(0, 0.82, 0);
    this.rimRing.material.color.setHSL(0.52, 1.0, 0.55 + Math.sin(this.time * 2.2) * 0.08).multiplyScalar(1.9);
    if (this.halo) this.halo.rotation.z = this.time * 0.1;
    if (this.car) {
      // gentle lighting idle animation on wheels? keep static; show headlights on
    }
  }

  render() {
    this.pipeline.render(this.scene, this.camera);
  }

  dispose() {
    if (this.car) { this.car.dispose(); this.car = null; }
    this.envMap?.dispose();
  }
}
