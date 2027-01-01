// Per-preset switches for the new effects. Renderer, Particles and TrackBuilder read these.
import { QUALITY_PRESETS } from '../config.js';

const FLAGS = {
  low: { ao: false, motionBlur: false, wetReflections: false, maxParticles: 300, smashables: 0.4, lodDistance: 40 },
  medium: { ao: false, motionBlur: false, wetReflections: false, maxParticles: 700, smashables: 0.7, lodDistance: 70 },
  high: { ao: true, motionBlur: true, wetReflections: true, maxParticles: 1400, smashables: 1, lodDistance: 120 },
  ultra: { ao: true, motionBlur: true, wetReflections: true, maxParticles: 2400, smashables: 1, lodDistance: 200 },
};

for (const [id, flags] of Object.entries(FLAGS)) Object.assign(QUALITY_PRESETS[id], flags);
