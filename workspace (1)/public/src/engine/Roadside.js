// Agent 4: draws the ramps and cones of a track and knocks the cones over.
import * as THREE from 'three';
import { buildExtras } from '../race/trackExtras.js';
import { playSmash } from '../audio/WorldAudio.js';

const GRAVITY = 9.81;

function wedge(geom, ramp) {
  const L = geom.length, steps = 8, half = ramp.width / 2;
  const pos = [], index = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const s = (ramp.start + (ramp.end - ramp.start) * t) * L;
    const i = geom.indexAtS(s), p = geom.pointAtS(s);
    for (const lat of [ramp.lat - half, ramp.lat + half]) {
      const x = p.x + geom.rx[i] * lat, z = p.z + geom.rz[i] * lat;
      pos.push(x, p.y + 0.03 + ramp.height * t, z, x, p.y, z); // top, foot
    }
  }
  const quad = (a, b, c, d) => index.push(a, b, c, b, d, c);
  for (let k = 0; k < steps; k++) {
    const a = k * 4, b = a + 4;
    quad(a, a + 2, b, b + 2); // deck
    quad(a + 1, a, b + 1, b); // one side
    quad(a + 2, a + 3, b + 2, b + 3); // other side
  }
  const end = steps * 4;
  quad(end, end + 2, end + 1, end + 3); // lip face
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(index);
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  flat.computeVertexNormals();
  return flat;
}

export class Roadside {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.cones = [];
    this.owned = [];
    this.lap = 0;
  }

  build(geom) {
    const def = geom.def;
    if (!def.ramps) Object.assign(def, buildExtras(geom));
    this.group = new THREE.Group();
    const own = (x) => { this.owned.push(x); return x; };
    const rampMat = own(new THREE.MeshStandardMaterial({ color: 0xf2a900, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide }));
    for (const r of def.ramps) this.group.add(new THREE.Mesh(own(wedge(geom, r)), rampMat));
    const coneGeo = own(new THREE.ConeGeometry(0.28, 0.75, 10).translate(0, 0.375, 0));
    const coneMat = own(new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.6 }));
    for (const o of def.smashables) {
      const s = o.at * geom.length, i = geom.indexAtS(s), p = geom.pointAtS(s);
      const mesh = new THREE.Mesh(coneGeo, coneMat);
      const home = new THREE.Vector3(p.x + geom.rx[i] * o.lat, geom.surfaceY(s / geom.spacing, o.lat), p.z + geom.rz[i] * o.lat);
      mesh.position.copy(home);
      this.group.add(mesh);
      this.cones.push({ s, lat: o.lat, home, mesh, v: null });
    }
    this.scene.add(this.group);
  }

  reset() {
    for (const c of this.cones) {
      c.v = null;
      c.mesh.position.copy(c.home);
      c.mesh.rotation.set(0, 0, 0);
    }
  }

  update(dt, debris) {
    const race = window.__game?.race;
    if (!race) return;
    if (!this.group) this.build(race.geom);
    const p = race.sim.player, car = p.car;
    if (p.laps !== this.lap) { this.lap = p.laps; this.reset(); }
    for (const c of this.cones) {
      if (c.v) {
        if (c.mesh.position.y <= c.home.y && c.v.y < 0) continue; // at rest
        c.v.y -= GRAVITY * dt;
        c.mesh.position.addScaledVector(c.v, dt);
        c.mesh.rotation.x += dt * 9;
        c.mesh.rotation.z += dt * 6;
        if (c.mesh.position.y < c.home.y) { c.mesh.position.y = c.home.y; c.mesh.rotation.set(Math.PI / 2, 0, c.mesh.rotation.z); }
      } else if (Math.abs(p.s - c.s) < 2.5 && Math.abs(p.lateral - c.lat) < 1.8 && (car.y || 0) < 1.5) {
        c.v = new THREE.Vector3(car.vx * 0.7, 4 + Math.random() * 3, car.vz * 0.7);
        debris.burst(c.home, car.vx, car.vz, 4);
        playSmash();
      }
    }
  }

  dispose() {
    this.group?.removeFromParent();
    for (const x of this.owned) x.dispose();
    this.owned = [];
    this.cones = [];
    this.group = null;
  }
}
