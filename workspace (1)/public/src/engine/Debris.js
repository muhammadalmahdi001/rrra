// Crash debris simulated with Rapier. The game still runs if Rapier cannot load.
import * as THREE from 'three';
import { Roadside } from './Roadside.js';
import '../audio/WorldAudio.js';

let RAPIER = null;
const ready = import('/vendor/rapier/rapier.es.js')
  .then(async (m) => { const r = m.default || m; await r.init(); RAPIER = r; })
  .catch((err) => console.warn('Debris disabled', err));

export class Debris {
  constructor(scene) {
    this.scene = scene;
    this.pieces = [];
    this.roadside = new Roadside(scene);
    this.geo = new THREE.BoxGeometry(0.28, 0.07, 0.18);
    this.mat = new THREE.MeshStandardMaterial({ color: 0x22252b, metalness: 0.7, roughness: 0.4 });
    ready.then(() => {
      if (!RAPIER || this.disposed) return;
      this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      this.ground = this.world.createCollider(RAPIER.ColliderDesc.cuboid(60, 0.5, 60));
    });
  }

  burst(at, vx, vz, count = 10) {
    if (!this.world) return;
    this.ground.setTranslation({ x: at.x, y: at.y - 0.9, z: at.z });
    const spread = (n) => (Math.random() - 0.5) * n;
    for (let i = 0; i < count; i++) {
      if (this.pieces.length >= 40) this.remove(0);
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(at.x + spread(1.5), at.y + 0.3, at.z + spread(1.5))
        .setLinvel(vx * 0.6 + spread(8), 2 + Math.random() * 4, vz * 0.6 + spread(8))
        .setAngvel({ x: spread(18), y: spread(18), z: spread(18) }));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.14, 0.035, 0.09).setRestitution(0.35), body);
      const mesh = new THREE.Mesh(this.geo, this.mat);
      mesh.position.copy(body.translation());
      this.scene.add(mesh);
      this.pieces.push({ body, mesh, age: 0 });
    }
  }

  remove(i) {
    const [p] = this.pieces.splice(i, 1);
    this.scene.remove(p.mesh);
    this.world.removeRigidBody(p.body);
  }

  update(dt) {
    this.roadside.update(dt, this);
    if (!this.world || !this.pieces.length) return;
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      p.age += dt;
      p.mesh.position.copy(p.body.translation());
      p.mesh.quaternion.copy(p.body.rotation());
      if (p.age > 3) this.remove(i);
    }
  }

  dispose() {
    this.disposed = true;
    this.roadside.dispose();
    while (this.pieces.length) this.remove(0);
    this.geo.dispose();
    this.mat.dispose();
    this.world?.free();
  }
}
