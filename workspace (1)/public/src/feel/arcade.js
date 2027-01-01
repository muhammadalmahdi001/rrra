// Popups, sounds and rumble for takedown, slipstream, boost and respawn.
import { AudioEngine } from '../audio/AudioEngine.js';
import { rumble } from '../input/haptics.js';

let audio = null;
const update = AudioEngine.prototype.update;
AudioEngine.prototype.update = function (...args) {
  audio = this;
  return update.apply(this, args);
};

const SOUNDS = {
  takedown: (a) => {
    a.playNoiseBurst(0.45, 0.4, 'lowpass', 700, 0.8);
    a.playTone(110, 0.4, 'sawtooth', 0.22, 0, 45);
    a.playTone(880, 0.18, 'square', 0.12, 0.12, 1320);
  },
  slipstream: (a) => a.playNoiseBurst(0.7, 0.16, 'bandpass', 900, 2.5),
  perfect: (a) => [784, 1175].forEach((f, i) => a.playTone(f, 0.14, 'triangle', 0.22, i * 0.07)),
  surge: (a) => {
    a.playTone(180, 0.7, 'sawtooth', 0.18, 0, 720);
    a.playNoiseBurst(0.6, 0.22, 'highpass', 1800, 0.7);
  },
  respawn: (a) => [440, 660].forEach((f, i) => a.playTone(f, 0.12, 'sine', 0.2, i * 0.09)),
};

/** Returns the popups for one of the player's events. */
export function arcadePopups(event, tracker) {
  const time = event.time || 0;
  let sound = event.type;
  let popup = null;
  if (event.type === 'takedown') {
    popup = tracker.award('TAKEDOWN', 500, time);
    rumble(1, 260);
  } else if (event.type === 'slipstream') {
    popup = tracker.award('SLIPSTREAM', 75, time);
  } else if (event.type === 'boost') {
    const surge = event.level === 3;
    sound = surge ? 'surge' : 'perfect';
    popup = tracker.award(surge ? 'SURGE' : 'PERFECT BOOST', surge ? 200 : 150, time);
    rumble(surge ? 0.7 : 0.4, surge ? 300 : 100);
  } else if (event.type === 'respawn') {
    tracker.combo = 0;
    tracker.comboUntil = 0;
    popup = { label: 'BACK ON TRACK', points: 0, combo: 0 };
  } else {
    return [];
  }
  if (audio) SOUNDS[sound]?.(audio);
  return [popup];
}
