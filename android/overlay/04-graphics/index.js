// Developer 4: graphics and performance. Runs before /src/main.js and adjusts the game at runtime.
import * as THREE from 'three';
import { QUALITY_PRESETS } from '/src/config.js';
import { RenderPipeline } from '/src/engine/Renderer.js';
import { Showroom } from '/src/engine/Showroom.js';
import { watchContext } from './context.js';
import { createMeter, tuningEnabled } from './perf.js';

const tuned = tuningEnabled();
let showroom = null;
let pipeline = null;

// The game never frees the render target behind each environment map (one per race).
const fromScene = THREE.PMREMGenerator.prototype.fromScene;
THREE.PMREMGenerator.prototype.fromScene = function (...args) {
  const target = fromScene.apply(this, args);
  target.texture.addEventListener('dispose', () => target.dispose());
  return target;
};

// Phone screens are dense and small: fewer pixels and samples look the same and cost much less.
if (tuned) {
  Object.assign(QUALITY_PRESETS.medium, { pixelRatio: 0.9 });
  Object.assign(QUALITY_PRESETS.high, { pixelRatio: 0.95, msaa: 2 });
  Object.assign(QUALITY_PRESETS.ultra, { pixelRatio: 1.15, msaa: 2 });
}

// Parts inside the body add shadow-pass triangles without changing the car's outline.
const HIDDEN_CASTER = /^(Interior|Engine|Axles)|Wipers|HoodInterior/;
function trimShadowCasters(root) {
  root.traverse((node) => {
    if (!HIDDEN_CASTER.test(node.name)) return;
    node.traverse((child) => { child.castShadow = false; });
  });
}

const size = new THREE.Vector2();
let current = null; // state for the race scene being drawn
let level = 0;      // 0 full, 1 no bloom, 2 no bloom and no shadows
let slowTime = 0;

function prepare(renderer, scene, camera) {
  const state = { scene, points: [], sun: null };
  level = 0;
  slowTime = 0;
  if (!tuned) return state;
  const cap = renderer.getContext().canvas.dataset.quality === 'ultra' ? 2048 : 1024;
  scene.traverse((node) => {
    if (node.isDirectionalLight && node.castShadow) {
      state.sun = node;
      node.shadow.mapSize.min(size.set(cap, cap));
    }
    if (node.isPoints && node.material.uniforms?.uScale) state.points.push(node);
  });
  trimShadowCasters(scene);
  // Draw distance: beyond this the fog hides everything, so nothing visible is lost.
  const density = scene.fog?.density;
  if (density > 0) {
    const far = Math.min(camera.far, Math.max(900, 2.6 / density));
    const sky = scene.getObjectByName('sky');
    if (sky) sky.scale.setScalar(Math.min(1, (far * 0.9) / 2600));
    camera.far = far;
    camera.updateProjectionMatrix();
  }
  return state;
}

const render = RenderPipeline.prototype.render;
RenderPipeline.prototype.render = function (scene, camera) {
  pipeline = this;
  const { renderer } = this;
  renderer.getContext().canvas.dataset.quality = this.qualityId;
  if (current?.scene !== scene) current = prepare(renderer, scene, camera);
  // Smoke and sparks: size them for the pixels really drawn (the game uses screen density).
  if (current.points.length) {
    const height = renderer.getDrawingBufferSize(size).y;
    for (const p of current.points) p.material.uniforms.uScale.value = height * (420 / 900);
  }
  meter.beginFrame(renderer);
  if (level >= 1) renderer.render(scene, camera);
  else render.call(this, scene, camera);
};

// Second safety net: the game lowers resolution first; if that is not enough, drop effects.
const tick = RenderPipeline.prototype.tick;
RenderPipeline.prototype.tick = function (dt, options = {}) {
  tick.call(this, dt, options);
  meter.frame(dt, this.renderer, current?.scene);
  if (!tuned || options.adaptive === false || level >= 2) return;
  slowTime = this.autoScale <= 0.56 && this.frameMs > 34 ? slowTime + dt : 0;
  if (slowTime < 3) return;
  slowTime = 0;
  level += this.quality.bloom && level === 0 ? 1 : 2 - level;
  if (level >= 2 && current?.sun) current.sun.castShadow = false;
};

const showroomRender = Showroom.prototype.render;
Showroom.prototype.render = function () {
  showroom = this;
  if (tuned && this.car && this.trimmed !== this.car) {
    trimShadowCasters(this.car.group);
    this.trimmed = this.car;
  }
  showroomRender.call(this);
};

const meter = createMeter({ tuned, getPipeline: () => pipeline, getLevel: () => level });
watchContext(document.getElementById('gl'), () => ({ showroom, pipeline }));
