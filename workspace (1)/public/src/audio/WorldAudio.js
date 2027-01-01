// Agent 4: ambience per track, tunnel reverb, rough-surface rumble, landing and smash sounds.
import { AudioEngine } from './AudioEngine.js';

// Filtered noise bed per environment; swell is how much it rises and falls.
const AMBIENCE = {
  city: { type: 'lowpass', freq: 320, gain: 0.05, swell: 0.2, rate: 0.13 },
  coast: { type: 'lowpass', freq: 600, gain: 0.07, swell: 0.8, rate: 0.11 },
  circuit: { type: 'bandpass', freq: 850, gain: 0.035, swell: 0.5, rate: 0.21 },
  alpine: { type: 'bandpass', freq: 450, gain: 0.06, swell: 0.6, rate: 0.07, chirp: 2600 },
  desert: { type: 'bandpass', freq: 280, gain: 0.06, swell: 0.4, rate: 0.05 },
  tokyo: { type: 'lowpass', freq: 500, gain: 0.05, swell: 0.15, rate: 0.3 },
};
const ROUGH = { kerb: 0.16, gravel: 0.22, dirt: 0.18, sand: 0.14, grass: 0.12 };

let engine = null;

export function playSmash() {
  if (!engine?.ctx) return;
  engine.playNoiseBurst(0.18, 0.35, 'bandpass', 1900, 0.9);
  engine.playTone(210, 0.12, 'square', 0.1, 0, 80);
}

function loop(audio, type, freq) {
  const ctx = audio.ctx;
  const source = audio._noiseSource();
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.sfxGain);
  source.start();
  return { filter, gain };
}

/** Send to a synthetic concrete-tube reverb, opened only inside tunnels. */
function reverb(audio) {
  const ctx = audio.ctx, length = Math.floor(ctx.sampleRate * 1.4);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  const send = ctx.createGain();
  send.gain.value = 0;
  const convolver = ctx.createConvolver();
  convolver.buffer = impulse;
  audio.sfxGain.connect(send);
  send.connect(convolver);
  convolver.connect(audio.masterGain);
  return send;
}

const update = AudioEngine.prototype.update;
AudioEngine.prototype.update = function (dt) {
  update.call(this, dt);
  if (!this.ctx) return;
  engine = this;
  const w = (this.worldSound ||= { bed: loop(this, 'lowpass', 400), rumble: loop(this, 'lowpass', 140), send: reverb(this), time: 0, airborne: false });
  const now = this.ctx.currentTime;
  const race = window.__game?.race;
  const live = race && !race.paused && !race.done;
  const set = (param, value) => param.setTargetAtTime(value, now, 0.15);
  if (!live) {
    set(w.bed.gain.gain, 0);
    set(w.rumble.gain.gain, 0);
    set(w.send.gain, 0);
    w.airborne = false;
    return;
  }
  const { geom, sim } = race;
  const p = sim.player, car = p.car;
  w.time += dt;

  const amb = AMBIENCE[geom.def.env] || AMBIENCE.city;
  w.bed.filter.type = amb.type;
  set(w.bed.filter.frequency, amb.freq);
  const inside = geom.tunnelCovers(p.s);
  const swell = 1 + amb.swell * Math.sin(w.time * amb.rate * Math.PI * 2);
  set(w.bed.gain.gain, inside ? 0.01 : amb.gain * swell);
  set(w.send.gain, inside ? 0.55 : 0);
  if (amb.chirp && !inside && Math.random() < dt * 0.25) this.playTone(amb.chirp, 0.09, 'sine', 0.05, 0, amb.chirp * 1.3);

  const onEdge = Math.abs(p.lateral) > geom.width / 2 - 1.2;
  const surface = onEdge ? 'kerb' : geom.surfaceAt(p.locIndex, p.lateral);
  const speed = Math.min(1, car.speed / 45);
  set(w.rumble.gain.gain, car.airborne ? 0 : (ROUGH[surface] || 0) * speed);
  set(w.rumble.filter.frequency, 80 + speed * 160);

  if (w.airborne && !car.airborne) {
    this.playNoiseBurst(0.25, 0.45, 'lowpass', 220, 0.8);
    this.playTone(90, 0.22, 'sine', 0.35, 0, 45);
  }
  w.airborne = !!car.airborne;
};
