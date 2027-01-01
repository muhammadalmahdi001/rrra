// APEX VELOCITY — WebGL renderer, post-processing and adaptive quality controller.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { QUALITY_PRESETS, QUALITY_ORDER } from '../config.js';

// Edge blur that grows with speed, plus a soft vignette. The middle stays sharp.
const SpeedShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    void main() {
      vec2 dir = vUv - vec2(0.5, 0.45);
      float edge = smoothstep(0.18, 0.7, length(dir));
      vec4 sum = vec4(0.0);
      for (int i = 0; i < 8; i++) sum += texture2D(tDiffuse, vUv - dir * edge * amount * (float(i) / 7.0));
      sum /= 8.0;
      sum.rgb *= 1.0 - edge * 0.22;
      gl_FragColor = sum;
    }`,
};

export class RenderPipeline {
  constructor(canvas, initialQuality = 'high') {
    this.canvas = canvas;
    this.qualityId = QUALITY_PRESETS[initialQuality] ? initialQuality : 'high';
    this.autoDownscales = 0;
    this.autoScale = 1.0; // additional adaptive multiplier
    this.fps = 60; this.frameMs = 16.7; this._fpsAccum = 0; this._fpsFrames = 0;
    this._fpsWindow = 0; this._lowFpsTime = 0; this._highFpsTime = 0;
    this.onAutoQuality = null;
    this.speedKph = 0;

    const preset = this.quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: preset.msaa === 0, powerPreference: 'high-performance', stencil: false, alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy?.() || 4;

    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.outputPass = null;
    this._scene = null; this._camera = null;
    this._buildPost(initialQuality);
    this.setSize(window.innerWidth, window.innerHeight);
  }

  get quality() { return QUALITY_PRESETS[this.qualityId] || QUALITY_PRESETS.high; }

  get effectivePixelRatio() {
    const q = this.quality;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    return Math.max(0.55, Math.min(q.pixelRatio, q.pixelRatio * dpr / Math.max(1, dpr > 1 ? dpr : 1) * 1) * this.autoScale);
  }

  _buildPost(qualityId) {
    const q = QUALITY_PRESETS[qualityId];
    if (this.composer) { try { this.composer.dispose(); } catch { /* ignore */ } this.composer = null; }
    this.bloomPass = null; this.outputPass = null; this.renderPass = null; this.aoPass = null;
    if (!q.bloom) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
      type: THREE.HalfFloatType, samples: q.msaa, depthBuffer: true, stencilBuffer: false,
    });
    const composer = new EffectComposer(this.renderer, rt);
    composer.setPixelRatio(this.effectivePixelRatio);
    composer.setSize(window.innerWidth, window.innerHeight);
    const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    renderPass.enabled = false;
    composer.addPass(renderPass);
    // Contact shadows under cars and scenery. `ao` comes from feel/quality.js.
    if (q.ao) {
      const ao = new GTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), size.x, size.y);
      ao.updateGtaoMaterial({ radius: 0.6, thickness: 1, distanceFallOff: 1 });
      ao.blendIntensity = 0.85;
      ao.enabled = false;
      composer.addPass(ao);
      this.aoPass = ao;
    }
    const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), q.bloomStrength, 0.62, 0.78);
    composer.addPass(bloom);
    this.speedPass = new ShaderPass(SpeedShader);
    composer.addPass(this.speedPass);
    const output = new OutputPass();
    composer.addPass(output);
    this.composer = composer; this.renderPass = renderPass; this.bloomPass = bloom; this.outputPass = output;
  }

  setQuality(qualityId) {
    if (!QUALITY_PRESETS[qualityId]) return;
    if (this.qualityId === qualityId) return;
    this.qualityId = qualityId;
    this.autoScale = 1.0;
    const q = this.quality;
    this.renderer.shadowMap.enabled = true;
    this._buildPost(qualityId);
    this.setSize(window.innerWidth, window.innerHeight);
  }

  setAutoScale(scale) {
    this.autoScale = Math.max(0.55, Math.min(1, scale));
    this._applySize();
  }

  setSize(w, h) {
    this.width = Math.max(2, w); this.height = Math.max(2, h);
    const q = this.quality;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pr = Math.max(0.55, Math.min(q.pixelRatio * Math.min(dpr, 1.5), q.pixelRatio * 1.5) * this.autoScale);
    this._pixelRatio = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      if (this.bloomPass) this.bloomPass.setSize(w * pr, h * pr);
    }
  }

  _applySize() {
    if (this.width && this.height) this.setSize(this.width, this.height);
  }

  /** Render a scene (with bloom when enabled by the active quality preset). */
  render(scene, camera) {
    const q = this.quality;
    if (this.composer && q.bloom && camera && scene) {
      if (this.renderPass.scene !== scene) this.renderPass.scene = scene;
      if (this.renderPass.camera !== camera) this.renderPass.camera = camera;
      this.renderPass.enabled = true;
      if (this.aoPass) { this.aoPass.scene = scene; this.aoPass.camera = camera; this.aoPass.enabled = true; }
      // No blur below 90 km/h; full strength from 290 km/h.
      this.speedPass.uniforms.amount.value = q.motionBlur === false ? 0 : THREE.MathUtils.clamp((this.speedKph - 90) / 200, 0, 1) * 0.09;
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
  }

  /** Call once per frame; tracks FPS and optional adaptive resolution. */
  tick(dt, { adaptive = true } = {}) {
    const ms = dt * 1000;
    this.frameMs += (ms - this.frameMs) * 0.08;
    this._fpsAccum += dt; this._fpsFrames++;
    if (this._fpsAccum >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsAccum);
      this._fpsAccum = 0; this._fpsFrames = 0;
    }
    if (!adaptive) return;
    // Adaptive resolution: if sustained low FPS, reduce internal resolution (max 3 steps).
    if (this.frameMs > 26) { this._lowFpsTime += dt; this._highFpsTime = 0; }
    else if (this.frameMs < 17.5) { this._highFpsTime += dt; this._lowFpsTime = 0; }
    else { this._lowFpsTime = 0; this._highFpsTime = 0; }
    if (this._lowFpsTime > 2.5) {
      this._lowFpsTime = 0;
      if (this.autoScale > 0.56) {
        this.autoScale = Math.max(0.55, this.autoScale - 0.15);
        this._applySize();
        this.autoDownscales++;
        this.onAutoQuality?.(this.autoScale);
      }
    } else if (this._highFpsTime > 6 && this.autoScale < 1) {
      this._highFpsTime = 0;
      this.autoScale = Math.min(1, this.autoScale + 0.08);
      this._applySize();
    }
  }

  dispose() {
    try { this.composer?.dispose(); } catch { /* ignore */ }
    this.renderer.dispose();
  }
}

export function nextQuality(q) {
  const i = QUALITY_ORDER.indexOf(q);
  return QUALITY_ORDER[Math.min(QUALITY_ORDER.length - 1, i + 1)] || 'high';
}
