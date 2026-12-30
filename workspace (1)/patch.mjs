// Fixes to the uploaded sources, applied at build time. Safe to run more than once.
import fs from 'node:fs';

const fix = (file, from, to) => {
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes(to)) return;
  if (!text.includes(from)) throw new Error(`patch failed: ${file}: ${from}`);
  fs.writeFileSync(file, text.replace(from, () => to));
};
const dom = 'public/src/ui/dom.js';
const hud = 'public/src/ui/Hud.js';
const track = 'public/src/engine/TrackBuilder.js';

// Minimap was mirrored compared with the 3D view.
fix(dom, 'const px = (x) => ox + (x - minX) * sc;', 'const px = (x) => W - (ox + (x - minX) * sc);');
fix(hud, 'ctx.rotate(Math.atan2(dx, -dz) * 0 + Math.atan2(dx, dz) + Math.PI / 2);', "ctx.rotate(-f.mapCars.find((c) => c.isPlayer).yaw);");
// Escape stopped pausing after a dialog had been closed.
fix(dom, "if (dismissable) document.removeEventListener('keydown', escHandler);", "if (dismissable) document.removeEventListener('keydown', escHandler, true);");
// Camera tilted the horizon.
fix('public/src/engine/CameraController.js', 'cam.rotation.z += (roll - cam.rotation.z) * 0.15;', 'cam.rotateZ(roll);');
// Scenery merge mixed indexed and non-indexed geometry, which crashed rendering.
fix(track, "import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';",
  "import { mergeGeometries as mergeRaw } from 'three/addons/utils/BufferGeometryUtils.js';\nconst mergeGeometries = (parts, groups) => mergeRaw(parts.map((g) => (g.index ? g.toNonIndexed() : g)), groups);");

// Car realism: open wheel arches, smoother bodywork, multi-spoke wheels, mirrors, exhausts, glossier paint.
const car = 'public/src/engine/CarModel.js';
fix(car, 'const S = 26;\n  const K = 14;', 'const S = 96;\n  const K = bodyRing(bf, 0).length;');
fix(car, 'return pts; // 14 points', `// Spline through the section so panels curve instead of creasing.
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)), true, 'centripetal');
  const z = bf.zAt(t), R = bf.wheelR, reach = R * 1.17;
  let arch = 0;
  for (const axle of [bf.WB / 2, -bf.WB / 2]) {
    const d = Math.abs(z - axle);
    if (d < reach) arch = Math.max(arch, R + Math.sqrt(reach * reach - d * d));
  }
  return curve.getPoints(48).slice(0, 48).map((v) => [v.x, arch && Math.abs(v.x) > w * 0.7 ? Math.max(v.y, Math.min(arch, ys - 0.05) + v.y * 0.02) : v.y]);`);
fix(car, 'return { H, L, W, WB, halfW,', 'return { wheelR: dims.wheelR, H, L, W, WB, halfW,');
fix(car, 'i < 5; i++) {\n    for (const off of [-0.115, 0.115]) {', 'i < 10; i++) {\n    for (const off of [0]) {');
fix(car, '(i / 5) * Math.PI * 2', '(i / 10) * Math.PI * 2');
fix(car, 'BoxGeometry(W * 0.5, 0.052, spokeLen)', 'BoxGeometry(W * 0.22, 0.034, spokeLen)');
fix(car, 'spoke.translate(0, 0, R * 0.43);', 'spoke.translate(W * 0.3, 0, R * 0.39);\n      const mirrored = spoke.clone(); mirrored.translate(-W * 0.6, 0, 0); mirrored.rotateX(ang); parts.push(mirrored);');
fix(car, 'well.position.x = -side * 0.01;', 'well.position.x = -side * (vehicle.specs.dims.wheelW * 0.5 + 0.04);');
fix(car, 'metallic: { roughness: 0.28, metalness: 0.82, clearcoat: 0.9, clearcoatRoughness: 0.06, env: 1.45 }', 'metallic: { roughness: 0.26, metalness: 0.7, clearcoat: 0.9, clearcoatRoughness: 0.06, env: 1.3 }');
fix(car, '  // ---- Wheels ----', `  // ---- Mirrors & exhausts ----
  {
    const t = bf.cabinT[1] - 0.05;
    for (const s of [-1, 1]) {
      const stalk = addMesh(new THREE.BoxGeometry(0.16, 0.03, 0.05), carbonMat, detailGroup, 'detail_mirror_stalk');
      stalk.position.set(s * (bf.widthAt(t) * 0.92), bf.deckY(t) + 0.07, bf.zAt(t));
      const shell = addMesh(new THREE.SphereGeometry(0.1, 16, 12), paintMat, detailGroup, 'detail_mirror');
      shell.scale.set(1.25, 0.65, 0.8);
      shell.position.set(s * (bf.widthAt(t) * 0.92 + 0.12), bf.deckY(t) + 0.11, bf.zAt(t));
      const pipe = addMesh(new THREE.CylinderGeometry(0.065, 0.065, 0.14, 18, 1, true), shared.chrome, detailGroup, 'detail_exhaust');
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(s * bf.W * 0.2, bf.bottomAt(0) + 0.1, -bf.L / 2 - 0.03);
    }
  }

  // ---- Wheels ----`);
// Showroom: bloom washed the car out on High graphics, so render it without bloom.
fix('public/src/engine/Showroom.js', 'this.pipeline.render(this.scene, this.camera);', 'this.pipeline.renderer.render(this.scene, this.camera);');
// The capped tyre hid the rims: open it and give it ring-shaped sidewalls.
fix(car, 'const tire = new THREE.CylinderGeometry(R, R, W, 28, 1, false);', 'const tire = new THREE.CylinderGeometry(R, R, W, 40, 1, true);');
fix(car, 'const mergedTire = mergeGeometries([tire, shoulder1, shoulder2], false);',
  `const walls = [1, -1].map((s) => { const g = new THREE.RingGeometry(R * 0.71, R * 0.95, 40); g.rotateY(s * Math.PI / 2); g.translate(s * W / 2, 0, 0); return g; });
  const mergedTire = mergeGeometries([tire, shoulder1, shoulder2, ...walls], false);`);

// Swap the code-built cars for a real 3D model.
const visual = 'public/src/engine/VehicleVisual.js';
const main = 'public/src/main.js';
fix(visual, "import { VEHICLE_BY_ID }", "import { makeModelCar } from './ModelCar.js';\nimport { VEHICLE_BY_ID }");
fix(visual, '    const opts = { shadows: this.shadows };\n', `    const opts = { shadows: this.shadows };
    const model = makeModelCar(def, customization, !this.lod);
    if (model) {
      this.lod = false;
      this.group = model.group; this.high = model.group; this.ud = model.group.userData;
      this.materials = model.materials;
      this.wheels = model.wheels; this.wheelSets = [model.wheels];
      setHeadlights(this.high, this._headlights);
      return;
    }
`);
fix(visual, '      this.group = null; this.high = null;\n', '      this.group = null; this.high = null;\n      this.materials?.forEach((m) => m.dispose());\n      this.materials = null;\n');
fix(main, 'import { AudioEngine }', "import { loadCarModels } from './engine/ModelCar.js';\nimport { AudioEngine }");
fix(main, '    await store.init();\n', "    await store.init();\n    // If the model cannot load, the game still runs with the built-in cars.\n    await loadCarModels().catch((err) => console.warn('Car model unavailable', err));\n");
fix(main, "    card('Controls',", `    card(null, h('small', { text: '3D car: "Car Concept" from Khronos glTF Sample Assets, CC BY 4.0, recoloured and simplified.' })),
    card('Controls',`);
await import('./fetch-car.mjs');
