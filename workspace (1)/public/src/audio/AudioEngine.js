// APEX VELOCITY — Fully procedural WebAudio engine: engine notes, tyres, wind, nitro, collisions,
// UI feedback and synthesized music. No external audio assets are required.

const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
function noteFreq(name) {
  const m = /^([A-G]#?)(-?\d)$/.exec(name);
  if (!m) return 220;
  const midi = 12 * (parseInt(m[2], 10) + 1) + NOTE[m[1]];
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.volumes = { master: 0.85, music: 0.55, sfx: 0.9 };
    this.engine = null;
    this.tyre = null;
    this.wind = null;
    this.nitro = null;
    this.musicMode = 'off';
    this.musicIntensity = 0;
    this._nextNoteTime = 0;
    this._step = 0;
    this._muted = false;
    this._noiseBuf = null;
    this._shiftTimer = 0;
    this._lastRpmNorm = 0;
  }

  /** Must be called from a user gesture (click / key) to satisfy autoplay policies. */
  async unlock() {
    if (!this.ctx) this._init();
    if (this.ctx && this.ctx.state === 'suspended') {
      try { await this.ctx.resume(); } catch { /* ignore */ }
    }
    this.started = !!this.ctx && this.ctx.state === 'running';
  }

  _init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch { this.ctx = new AC(); }
    const ctx = this.ctx;
    // master chain
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volumes.master;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15; comp.knee.value = 22; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.22;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.08;
    this.masterGain.connect(comp); comp.connect(limiter); limiter.connect(ctx.destination);
    this.sfxGain = ctx.createGain(); this.sfxGain.gain.value = this.volumes.sfx; this.sfxGain.connect(this.masterGain);
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = this.volumes.music; this.musicGain.connect(this.masterGain);
    // noise buffer (2s white noise)
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      d[i] = w;
      last = w;
    }
    this._noiseBuf = buf;
    this._buildEngineLayers();
    this._buildTyreLayers();
    this._buildWindLayers();
    this._buildNitroLayers();
  }

  _noiseSource() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf; src.loop = true;
    return src;
  }

  // -------------------------------------------------------------------------
  // Engine voice: multi-oscillator additive/subtractive hybrid
  // -------------------------------------------------------------------------
  _buildEngineLayers() {
    const ctx = this.ctx;
    const eg = ctx.createGain(); eg.gain.value = 0; eg.connect(this.sfxGain);
    this.engine = { out: eg, nodes: null, profile: null };
  }

  _setupEngineVoice(spec) {
    const ctx = this.ctx;
    if (!this.engine) return;
    const old = this.engine.nodes;
    if (old) {
      for (const o of old.oscs) { try { o.stop(); } catch { /* ignore */ } }
      for (const n of old.nodes) { try { n.disconnect(); } catch { /* ignore */ } }
    }
    const snd = spec.sound || {};
    const profile = {
      cylinders: snd.cylinders || 6, idle: snd.idle || 900, redline: snd.redline || 7600,
      tone: snd.tone || 320, rasp: snd.rasp ?? 0.5, whine: snd.whine ?? 0.1, electric: snd.electric ?? 0,
      name: snd.name || 'Engine',
    };
    const oscs = [];
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900; filter.Q.value = 1.1;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * (1.6 + profile.rasp * 2.4)); }
    shaper.curve = curve;
    const pre = ctx.createGain(); pre.gain.value = 1;
    const out = this.engine.out;
    // Main firing oscillators
    const osc1 = ctx.createOscillator(); osc1.type = profile.electric > 0.5 ? 'sawtooth' : 'sawtooth';
    const osc2 = ctx.createOscillator(); osc2.type = 'square';
    const osc3 = ctx.createOscillator(); osc3.type = 'sawtooth';
    const g1 = ctx.createGain(); g1.gain.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.32 * (0.5 + profile.rasp * 0.7);
    const g3 = ctx.createGain(); g3.gain.value = 0.22;
    osc1.connect(g1); osc2.connect(g2); osc3.connect(g3);
    g1.connect(pre); g2.connect(pre); g3.connect(pre);
    // Sub rumble
    const sub = ctx.createOscillator(); sub.type = 'sine';
    const subG = ctx.createGain(); subG.gain.value = 0.35;
    sub.connect(subG); subG.connect(pre);
    // intake / exhaust noise
    const noise = this._noiseSource();
    const nFilter = ctx.createBiquadFilter(); nFilter.type = 'bandpass'; nFilter.frequency.value = 600; nFilter.Q.value = 0.9;
    const nGain = ctx.createGain(); nGain.gain.value = 0.0;
    noise.connect(nFilter); nFilter.connect(nGain); nGain.connect(pre);
    // turbo / electric whine
    const whine = ctx.createOscillator(); whine.type = 'sine';
    const whineG = ctx.createGain(); whineG.gain.value = 0;
    whine.connect(whineG); whineG.connect(out);
    pre.connect(shaper); shaper.connect(filter); filter.connect(out);
    const nodes = [filter, shaper, pre, g1, g2, g3, subG, nFilter, nGain, whineG];
    oscs.push(osc1, osc2, osc3, sub, noise, whine);
    const t = ctx.currentTime;
    for (const o of oscs) { try { o.start(t); } catch { /* ignore */ } }
    this.engine.nodes = { osc1, osc2, osc3, sub, noise, whine, g1, g2, g3, subG, filter, shaper, nFilter, nGain, whineG, pre, nodes, oscs };
    this.engine.profile = profile;
    this.engine.currentSpec = spec;
  }

  setEngine(vehicleSpec) {
    if (!this.ctx || !this.engine) return;
    if (this.engine.currentSpec === vehicleSpec && this.engine.nodes) return;
    this._setupEngineVoice(vehicleSpec);
  }

  updateEngine(dt, t) {
    if (!this.ctx || !this.engine || !this.engine.nodes) return;
    const n = this.engine.nodes, p = this.engine.profile;
    const now = this.ctx.currentTime;
    const targetGain = t.active ? (0.11 + 0.24 * t.load * (0.55 + 0.45 * (t.rpmNorm || 0))) : 0;
    this.engine.out.gain.setTargetAtTime(targetGain, now, t.active ? 0.04 : 0.09);
    if (!t.active) return;
    const rpm = Math.max(p.idle * 0.8, t.rpm || p.idle);
    const electric = p.electric > 0.5;
    const base = electric ? (rpm / 60) * 3.2 : (rpm / 60) * (p.cylinders / 4) * 1.0; // firing frequency
    const f1 = Math.max(24, base);
    n.osc1.frequency.setTargetAtTime(f1, now, 0.025);
    n.osc2.frequency.setTargetAtTime(f1 * 0.5, now, 0.03);
    n.osc3.frequency.setTargetAtTime(f1 * 2.01 + 3, now, 0.03);
    n.sub.frequency.setTargetAtTime(f1 * 0.5, now, 0.04);
    const cutoff = (electric ? 1200 : 420) + (t.rpmNorm || 0) * (electric ? 5200 : 3600) + t.load * 1100 + (t.boosting ? 900 : 0);
    n.filter.frequency.setTargetAtTime(cutoff, now, 0.04);
    n.g1.gain.setTargetAtTime(electric ? 0.35 : 0.5, now, 0.05);
    n.g2.gain.setTargetAtTime(electric ? 0.08 : 0.3 * (0.4 + p.rasp * 0.8), now, 0.05);
    n.g3.gain.setTargetAtTime(electric ? 0.2 : 0.22 * (0.4 + (t.rpmNorm || 0) * 0.8), now, 0.05);
    n.subG.gain.setTargetAtTime(electric ? 0.2 : 0.32, now, 0.05);
    n.nGain.gain.setTargetAtTime((electric ? 0.0 : 0.05 + 0.12 * t.load * (0.4 + (t.rpmNorm || 0))) + (t.boosting ? 0.08 : 0), now, 0.05);
    n.nFilter.frequency.setTargetAtTime(450 + (t.rpmNorm || 0) * 1400, now, 0.06);
    // whine grows with rpm (turbo spool / EV motor)
    const whineAmt = (p.whine || 0) + (t.boosting ? 0.1 : 0) + (electric ? 0.22 : 0);
    n.whine.frequency.setTargetAtTime(700 + (t.rpmNorm || 0) * 3200 + (t.boosting ? 900 : 0), now, 0.05);
    n.whineG.gain.setTargetAtTime(whineAmt * (0.35 + 0.65 * (t.rpmNorm || 0)) * 0.35, now, 0.08);

    // Backfire pops on overrun / shift
    if (this._lastRpmNorm - (t.rpmNorm || 0) > 0.09 && (t.rpmNorm || 0) > 0.4 && this._shiftTimer <= 0) {
      this._shiftTimer = 0.16;
      if (t.pops !== false) this._backfire(0.55 + this.volumes.sfx * 0.2);
    }
    this._shiftTimer = Math.max(0, this._shiftTimer - dt);
    this._lastRpmNorm = t.rpmNorm || 0;
  }

  _backfire(intensity = 0.6) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const src = this._noiseSource();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 180 + Math.random() * 160; f.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.5 * intensity, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(now, Math.random()); src.stop(now + 0.14);
  }

  // -------------------------------------------------------------------------
  // Tyres: rolling hiss + skid squeal
  // -------------------------------------------------------------------------
  _buildTyreLayers() {
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(this.sfxGain);
    const rollNoise = this._noiseSource();
    const rollFilter = ctx.createBiquadFilter(); rollFilter.type = 'bandpass'; rollFilter.frequency.value = 420; rollFilter.Q.value = 0.7;
    const rollGain = ctx.createGain(); rollGain.gain.value = 0;
    rollNoise.connect(rollFilter); rollFilter.connect(rollGain); rollGain.connect(out);
    const squeal = ctx.createOscillator(); squeal.type = 'triangle'; squeal.frequency.value = 900;
    const squeal2 = ctx.createOscillator(); squeal2.type = 'sawtooth'; squeal2.frequency.value = 1350;
    const sqFilter = ctx.createBiquadFilter(); sqFilter.type = 'bandpass'; sqFilter.frequency.value = 1100; sqFilter.Q.value = 4.5;
    const sqGain = ctx.createGain(); sqGain.gain.value = 0;
    const sqGain2 = ctx.createGain(); sqGain2.gain.value = 0.4;
    squeal.connect(sqFilter); squeal2.connect(sqGain2); sqGain2.connect(sqFilter); sqFilter.connect(sqGain); sqGain.connect(out);
    const skidNoise = this._noiseSource();
    const skidFilter = ctx.createBiquadFilter(); skidFilter.type = 'highpass'; skidFilter.frequency.value = 1500;
    const skidGain = ctx.createGain(); skidGain.gain.value = 0;
    skidNoise.connect(skidFilter); skidFilter.connect(skidGain); skidGain.connect(out);
    const t = ctx.currentTime;
    rollNoise.start(t); squeal.start(t); squeal2.start(t); skidNoise.start(t, 0.7);
    this.tyre = { out, rollFilter, rollGain, squeal, squeal2, sqGain, sqFilter, skidGain, skidFilter, rollNoise, squealSrc: squeal, squeal2, skidNoise };
  }

  updateTyres(dt, t) {
    if (!this.ctx || !this.tyre) return;
    const now = this.ctx.currentTime, n = this.tyre;
    const active = t.active;
    const speedN = Math.min(1, (t.speedKph || 0) / 300);
    n.out.gain.setTargetAtTime(active ? 1 : 0, now, 0.08);
    n.rollGain.gain.setTargetAtTime(0.015 + speedN * 0.07, now, 0.26);
    n.rollFilter.frequency.setTargetAtTime(280 + speedN * 720, now, 0.3);
    const slip = Math.max(0, Math.min(1, t.slip || 0));
    const drift = t.drifting ? 0.65 : 0;
    const skidAmt = Math.min(1, slip * 0.8 + drift);
    n.sqGain.gain.setTargetAtTime(active ? skidAmt * 0.16 : 0, now, skidAmt > 0.05 ? 0.03 : 0.18);
    n.skidGain.gain.setTargetAtTime(active ? skidAmt * 0.09 : 0, now, 0.05);
    const squealHz = 780 + slip * 380 + Math.sin((t.time || 0) * 9.0) * 60 * skidAmt + speedN * 160;
    n.squeal.frequency.setTargetAtTime(squealHz, now, 0.03);
    n.squeal2.frequency.setTargetAtTime(squealHz * 1.53, now, 0.03);
    n.sqFilter.frequency.setTargetAtTime(900 + slip * 800, now, 0.05);
  }

  // -------------------------------------------------------------------------
  // Wind + nitro
  // -------------------------------------------------------------------------
  _buildWindLayers() {
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(this.sfxGain);
    const src = this._noiseSource();
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 500; filter.Q.value = 0.6;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(out);
    src.start(ctx.currentTime, 0.31);
    this.wind = { out, filter, gain };
  }

  updateWind(dt, t) {
    if (!this.ctx || !this.wind) return;
    const now = this.ctx.currentTime;
    const active = t.active;
    const speedN = Math.min(1.3, (t.speedKph || 0) / 320);
    this.wind.out.gain.setTargetAtTime(active ? 1 : 0, now, 0.1);
    this.wind.gain.gain.setTargetAtTime(speedN * speedN * 0.22 + (t.boosting ? 0.06 : 0), now, 0.15);
    this.wind.filter.frequency.setTargetAtTime(260 + speedN * 1300, now, 0.2);
  }

  _buildNitroLayers() {
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(this.sfxGain);
    const src = this._noiseSource();
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2400; hp.Q.value = 0.7;
    const ng = ctx.createGain(); ng.gain.value = 0;
    src.connect(hp); hp.connect(ng); ng.connect(out);
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 140;
    const of = ctx.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 900;
    const og = ctx.createGain(); og.gain.value = 0;
    osc.connect(of); of.connect(og); og.connect(out);
    const t = ctx.currentTime;
    src.start(t, 1.1); osc.start(t);
    this.nitro = { out, hp, ng, osc, og, of };
  }

  updateNitro(dt, t) {
    if (!this.ctx || !this.nitro) return;
    const now = this.ctx.currentTime, n = this.nitro;
    const on = t.active && t.boosting;
    n.out.gain.setTargetAtTime(on ? 1 : 0, now, on ? 0.05 : 0.16);
    n.ng.gain.setTargetAtTime(on ? 0.17 : 0, now, 0.08);
    n.hp.frequency.setTargetAtTime(1800 + (t.rpmNorm || 0) * 2400, now, 0.1);
    n.osc.frequency.setTargetAtTime(90 + (t.rpmNorm || 0) * 150 + (on ? 60 : 0), now, 0.06);
    n.og.gain.setTargetAtTime(on ? 0.1 : 0, now, 0.08);
  }

  // -------------------------------------------------------------------------
  // One-shot SFX
  // -------------------------------------------------------------------------
  _envGain(dest, peak, attack, decay, when = 0) {
    const ctx = this.ctx, now = ctx.currentTime + when;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + attack + decay);
    g.connect(dest);
    return { g, now };
  }

  playTone(freq, dur = 0.14, type = 'sine', vol = 0.4, when = 0, slideTo = null, dest = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, now);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(now); o.stop(now + dur + 0.03);
  }

  playNoiseBurst(dur, vol, filterType, freq, q = 1, when = 0, dest = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + when;
    const src = this._noiseSource();
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f); f.connect(g); g.connect(dest || this.sfxGain);
    src.start(now, Math.random()); src.stop(now + dur + 0.03);
  }

  playCollision(intensity = 0.5) {
    if (!this.ctx) return;
    const iv = Math.max(0.15, Math.min(1, intensity));
    this.playNoiseBurst(0.28 + iv * 0.22, 0.4 * iv + 0.12, 'lowpass', 380 + iv * 500, 0.7);
    this.playTone(95 + iv * 40, 0.22, 'sine', 0.45 * iv, 0, 38);
    this.playNoiseBurst(0.12, 0.22 * iv, 'bandpass', 1900 + iv * 1200, 2.2);
  }

  playScrape(intensity = 0.4) {
    if (!this.ctx) return;
    const iv = Math.max(0.1, Math.min(1, intensity));
    this.playNoiseBurst(0.2 + iv * 0.15, 0.2 * iv, 'bandpass', 2600 + Math.random() * 900, 5.5);
    this.playTone(520 + Math.random() * 280, 0.12, 'sawtooth', 0.07 * iv, 0, 340);
  }

  playShift() { this.playNoiseBurst(0.07, 0.14, 'bandpass', 1500, 1.4); this.playTone(160, 0.05, 'square', 0.05, 0, 90); }
  playClick() { this.playTone(720, 0.06, 'triangle', 0.18, 0, 980); }
  playHover() { this.playTone(520, 0.035, 'sine', 0.06); }
  playBack() { this.playTone(440, 0.08, 'triangle', 0.14, 0, 300); }
  playDenied() { this.playTone(180, 0.12, 'square', 0.14, 0, 140); this.playTone(140, 0.16, 'square', 0.12, 0.1, 110); }
  playPurchase() {
    [523, 659, 784, 1047].forEach((f, i) => this.playTone(f, 0.16, 'triangle', 0.2, i * 0.06));
    this.playNoiseBurst(0.25, 0.08, 'highpass', 3000, 1, 0.05);
  }
  playUpgrade() { this.playTone(240, 0.16, 'sawtooth', 0.14, 0, 520); this.playNoiseBurst(0.18, 0.12, 'bandpass', 1200, 2); [660, 880].forEach((f, i) => this.playTone(f, 0.12, 'triangle', 0.16, 0.12 + i * 0.06)); }
  playAchievement() { [784, 988, 1175, 1568].forEach((f, i) => this.playTone(f, 0.3, 'triangle', 0.2, i * 0.09)); }
  playLevelUp() { [440, 554, 659, 880, 1109].forEach((f, i) => this.playTone(f, 0.26, 'sawtooth', 0.1, i * 0.08)); }
  playLap() { this.playTone(880, 0.1, 'triangle', 0.2); this.playTone(1175, 0.16, 'triangle', 0.16, 0.09); }
  playBestLap() { [880, 1175, 1568].forEach((f, i) => this.playTone(f, 0.2, 'triangle', 0.18, i * 0.07)); }
  playCountdown(final = false) { if (final) this.playTone(880, 0.5, 'square', 0.26); else this.playTone(440, 0.2, 'square', 0.24); }
  playCheckpoint() { this.playTone(1046, 0.12, 'triangle', 0.22); this.playTone(1318, 0.2, 'triangle', 0.18, 0.08); }
  playEliminated() { this.playTone(300, 0.6, 'sawtooth', 0.2, 0, 70); this.playNoiseBurst(0.5, 0.2, 'lowpass', 500, 1); }
  playWin() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.playTone(f, 0.34, 'sawtooth', 0.09, i * 0.1)); [523, 659, 784].forEach((f, i) => this.playTone(f, 0.5, 'triangle', 0.14, 0.6 + i * 0.02)); }
  playThunder() { this.playNoiseBurst(1.6, 0.42, 'lowpass', 130, 0.6); this.playTone(52, 1.2, 'sine', 0.24, 0.05, 28); }

  // -------------------------------------------------------------------------
  // Volume control
  // -------------------------------------------------------------------------
  setVolumes({ master, music, sfx }) {
    if (master != null) this.volumes.master = master;
    if (music != null) this.volumes.music = music;
    if (sfx != null) this.volumes.sfx = sfx;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const m = this._muted ? 0 : this.volumes.master;
    this.masterGain.gain.setTargetAtTime(m, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.volumes.music, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.volumes.sfx, now, 0.05);
  }

  toggleMute() {
    this._muted = !this._muted;
    this.setVolumes({...this.volumes});
    return this._muted;
  }
  get muted() { return this._muted; }

  // -------------------------------------------------------------------------
  // Music sequencer (synthesized)
  // -------------------------------------------------------------------------
  startMusic(mode = 'menu') {
    if (!this.ctx) return;
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this._step = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.12;
  }

  stopMusic() { this.musicMode = 'off'; }

  setMusicIntensity(v) { this.musicIntensity = Math.max(0, Math.min(1, v)); }

  updateMusic() {
    if (!this.ctx || this.musicMode === 'off' || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this._nextNoteTime < now - 0.5) this._nextNoteTime = now + 0.05;
    let guard = 0;
    while (this._nextNoteTime < now + 0.22 && guard++ < 8) {
      if (this.musicMode === 'menu') this._scheduleMenuStep(this._step, this._nextNoteTime);
      else if (this.musicMode === 'race') this._scheduleRaceStep(this._step, this._nextNoteTime);
      else if (this.musicMode === 'results') this._scheduleMenuStep(this._step, this._nextNoteTime, true);
      this._step++;
      const bpm = this.musicMode === 'race' ? 126 : 84;
      this._nextNoteTime += 60 / bpm / 4;
    }
  }

  _musicVoice(type, freq, when, dur, vol, filterHz = 1800, dest = null, attack = 0.01, detune = 0) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, when);
    if (detune) o.detune.value = detune;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(filterHz, when); f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(f); f.connect(g); g.connect(dest || this.musicGain);
    o.start(when); o.stop(when + dur + 0.05);
  }

  _drum(when, kind, vol = 0.5) {
    const ctx = this.ctx;
    if (kind === 'kick') {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(150, when); o.frequency.exponentialRampToValueAtTime(42, when + 0.16);
      const g = ctx.createGain(); g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.24);
      o.connect(g); g.connect(this.musicGain); o.start(when); o.stop(when + 0.26);
    } else if (kind === 'snare' || kind === 'hat') {
      const src = ctx.createBufferSource(); src.buffer = this._noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = kind === 'snare' ? 'bandpass' : 'highpass';
      f.frequency.value = kind === 'snare' ? 1900 : 7200; f.Q.value = 0.9;
      const g = ctx.createGain();
      const d = kind === 'snare' ? 0.16 : 0.045;
      g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.0001, when + d);
      src.connect(f); f.connect(g); g.connect(this.musicGain);
      src.start(when, Math.random() * 1.5); src.stop(when + d + 0.02);
    }
  }

  _scheduleMenuStep(step, when, soft = false) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const roots = ['A2', 'F2', 'C3', 'G2'];
    const chords = [
      ['A3', 'C4', 'E4', 'A4'], ['F3', 'A3', 'C4', 'F4'], ['C4', 'E4', 'G4', 'C5'], ['G3', 'B3', 'D4', 'G4'],
    ];
    const root = noteFreq(roots[bar]);
    const chord = chords[bar];
    const bpm = 84, spb = 60 / bpm / 4;
    // Pad chord at start of each bar
    if (s === 0) {
      chord.forEach((n, i) => {
        const v = (soft ? 0.035 : 0.05);
        this._musicVoice('sawtooth', noteFreq(n), when, spb * 16.5, v, 900 + i * 140, null, 0.35, -7 + i * 3);
        this._musicVoice('triangle', noteFreq(n) * 2, when, spb * 16.5, v * 0.6, 1600, null, 0.5, 5);
      });
      this._musicVoice('sine', root * 0.5, when, spb * 15, 0.16, 400, null, 0.1);
    }
    // Arp plucks (every 2 steps)
    if (s % 2 === 0) {
      const seq = [0, 2, 1, 3, 2, 1, 3, 2];
      const idx = seq[(step / 2) % 8];
      const oct = (Math.floor(step / 16) % 2 === 0) ? 2 : 4;
      const f = noteFreq(chord[idx]) * oct;
      this._musicVoice('triangle', f, when, spb * 1.8, 0.075, 2400 + (this.musicIntensity || 0) * 1200, null, 0.008);
      this._musicVoice('sine', f * 2, when, spb * 1.2, 0.02, 4000, null, 0.005);
    }
    if (!soft && s % 8 === 4) this._drum(when, 'hat', 0.05);
    if (!soft && s === 0) this._drum(when, 'kick', 0.32);
  }

  _scheduleRaceStep(step, when) {
    const s = step % 32;
    const bar = Math.floor(step / 32) % 4;
    const bpm = 126, spb = 60 / bpm / 4;
    const roots = ['E2', 'E2', 'C2', 'D2'];
    const root = noteFreq(roots[bar]);
    const intensity = this.musicIntensity || 0;
    // drums
    if (s % 4 === 0) this._drum(when, 'kick', 0.62);
    if (s === 8 || s === 24) this._drum(when, 'snare', 0.34);
    if (s % 2 === 0) this._drum(when, 'hat', s % 4 === 2 ? 0.12 : 0.07);
    if (s === 30 && intensity > 0.4) this._drum(when, 'snare', 0.18);
    // bass line (driving 16ths with octave jumps)
    const bassPat = [0, 0, 12, 0, 0, 7, 0, 12, 0, 0, 12, 0, 7, 0, 12, 7];
    const bo = bassPat[s % 16];
    if (s % 1 === 0 && (s % 2 === 0 || s % 8 === 7)) {
      const f = root * Math.pow(2, bo / 12) * 0.5;
      this._musicVoice('sawtooth', f, when, spb * 1.4, 0.16, 420 + intensity * 900 + (bo ? 300 : 0), null, 0.006);
      this._musicVoice('square', f * 1.005, when, spb * 1.4, 0.07, 520 + intensity * 700, null, 0.006);
    }
    // lead arpeggio / stabs (8th notes) enter with intensity
    if (s % 4 === 2 && intensity > 0.15) {
      const leads = [0, 7, 12, 15, 12, 7, 19, 12, 0, 7, 14, 12, 7, 3, 7, 12];
      const lf = root * Math.pow(2, (leads[(step / 4 | 0) % 16]) / 12) * 2;
      this._musicVoice('sawtooth', lf, when, spb * 2.6, 0.055 + intensity * 0.04, 1600 + intensity * 2400, null, 0.008, 6);
      this._musicVoice('square', lf * 0.5, when, spb * 2.2, 0.03 + intensity * 0.02, 1400, null, 0.01, -5);
    }
    // chord stab every bar
    if (s === 0) {
      const minor = bar === 1 || bar === 2;
      const third = minor ? 3 : 4;
      [0, third, 7, 12].forEach((iv, i) => {
        this._musicVoice('sawtooth', root * 2 * Math.pow(2, iv / 12), when, spb * 6, 0.035, 1100 + intensity * 1500, null, 0.02, -6 + i * 4);
      });
    }
  }

  /** Per-frame audio upkeep. RaceManager calls updateEngine/updateTyres/etc. separately. */
  update(dt) {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended' && this.started) { /* will resume on gesture */ }
    this.updateMusic();
  }
}
