// Real 3D car model ("Car Concept", CC BY 4.0) recoloured and scaled for each vehicle.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FINISHES } from '../../../shared/catalog.js';
import { updateSurfaceFX } from './SurfaceFX.js';

const templates = {};

export async function loadCarModels() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load = async (name) => (await loader.loadAsync(`/models/${name}.glb`)).scene;
  [templates.high, templates.low] = await Promise.all([load('car'), load('car-lod')]);
}

export function makeModelCar(def, custom, detailed) {
  const source = detailed ? templates.high : templates.low;
  if (!source) return null;
  const model = source.clone(true);
  const own = new Map();
  const paint = new THREE.Color(custom.paint || def.paint);
  const rimColor = new THREE.Color(custom.rimColor || '#c0c7d0');
  const finish = FINISHES.find((f) => f.id === custom.finish) || FINISHES.find((f) => f.id === 'metallic');
  const hidden = [];
  const wheelNodes = [];
  model.traverse((o) => {
    if (/license|emblem/i.test(o.name)) hidden.push(o);
    // The opponents' copy drops parts that cannot be seen from outside.
    if (!detailed && /^(Interior|Engine|Axles)|Wipers|HoodInterior/.test(o.name)) hidden.push(o);
    if (/^Wheel(Front|Rear)[LR]$/.test(o.name)) wheelNodes.push(o);
    if (!o.isMesh) return;
    o.castShadow = detailed;
    const src = o.material;
    if (!own.has(src)) {
      const m = src.clone();
      if (/^Paint/.test(src.name)) {
        m.map = null;
        m.color.copy(paint);
        if (/^Paint 2/.test(src.name)) m.color.multiplyScalar(0.35);
        m.iridescence = 0;
        const { roughness, metalness, clearcoat, clearcoatRoughness } = finish;
        Object.assign(m, { roughness, metalness, clearcoat, clearcoatRoughness, envMapIntensity: finish.env });
        m.roughnessMap = m.metalnessMap = null;
        if (finish.carbon) m.color.multiplyScalar(0.55);
      }
      // These carry the Khronos logo, a trademark the model licence does not cover.
      if (/^(Rim|Brake$|Mirror|Hardware|License)/.test(src.name)) m.map = null;
      if (src.name === 'Brake') m.color.set(custom.caliperColor || '#ff3b30');
      if (/^Rim/.test(src.name)) m.color.copy(rimColor);
      // Transmission needs an extra render pass per frame, so use plain tinted glass.
      if (m.transmission > 0) Object.assign(m, { transmission: 0, transparent: true, opacity: 0.35, depthWrite: false });
      own.set(src, m);
    }
    o.material = own.get(src);
  });
  for (const o of hidden) o.removeFromParent();
  for (const w of wheelNodes) w.quaternion.identity(); // the source poses the front wheels mid-turn

  const holder = new THREE.Group();
  holder.add(model);
  holder.updateMatrixWorld(true);
  const centre = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  const front = wheelNodes.find((w) => w.name.startsWith('WheelFront'));
  if (centre(front).z < 0) model.rotation.y += Math.PI;
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const scale = def.specs.dims.length / (box.max.z - box.min.z);
  const mid = box.getCenter(new THREE.Vector3());
  holder.scale.setScalar(scale);
  holder.position.set(-mid.x * scale, -box.min.y * scale, -mid.z * scale);

  const group = new THREE.Group();
  const bodyGroup = new THREE.Group(); // leans and dips without moving the wheels
  bodyGroup.add(holder);
  group.add(bodyGroup);
  group.updateMatrixWorld(true);
  const wheels = [];
  let radius = 0.34;
  for (const node of wheelNodes) {
    const bounds = new THREE.Box3().setFromObject(node);
    const at = bounds.getCenter(new THREE.Vector3());
    radius = (bounds.max.y - bounds.min.y) / 2;
    const pivot = new THREE.Group();
    const spin = new THREE.Group();
    pivot.position.copy(at);
    pivot.add(spin);
    group.add(pivot);
    pivot.updateMatrixWorld(true);
    spin.attach(node);
    wheels.push({ pivot, spin, front: at.z > 0, side: Math.sign(at.x) || 1 });
  }
  const find = (name) => [...own.values()].find((m) => m.name === name);
  group.userData = {
    bodyGroup,
    dims: { ...def.specs.dims, wheelR: radius }, headMat: find('Headlight'), tailMat: find('Brakelight'),
  };
  if (detailed) addHeadlightBeam(group, def.specs.dims.length / 2);
  return { group, wheels, materials: [...own.values()] };
}

// One beam on the player's car, lit only where the fog colour says it is night.
function addHeadlightBeam(group, nose) {
  const beam = new THREE.SpotLight(0xeaf2ff, 0, 60, 0.5, 0.6, 1.2);
  beam.position.set(0, 0.7, nose);
  beam.target.position.set(0, 0, nose + 18);
  group.add(beam, beam.target);
  const update = (renderer, scene) => {
    const fog = scene.fog?.color;
    const night = !!fog && fog.getHexString() !== '05070d' && // the garage
      fog.r * 0.2126 + fog.g * 0.7152 + fog.b * 0.0722 < 0.05;
    beam.intensity = night && group.userData.headlightsOn !== false ? 80 : 0;
    updateSurfaceFX(renderer, scene, group);
  };
  group.traverse((o) => { if (o.isMesh) o.onBeforeRender = update; });
}
