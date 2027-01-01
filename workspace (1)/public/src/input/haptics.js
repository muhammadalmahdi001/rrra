// Rumble on gamepads and phones.
import { options } from '../state/options.js';

let busyUntil = 0;

export function rumble(strength, ms) {
  if (!options.vibration) return;
  const now = performance.now();
  // A weak buzz must not cut off a strong one that is still playing.
  if (now < busyUntil && strength < 0.6) return;
  busyUntil = now + ms;
  for (const pad of navigator.getGamepads?.() || []) {
    pad?.vibrationActuator
      ?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 })
      ?.catch(() => {});
  }
  navigator.vibrate?.(Math.round(ms * strength));
}

export function rumbleFor(event) {
  if (event.type === 'wallHit') rumble(0.8, 180);
  else if (event.type === 'nearMiss') rumble(0.25, 80);
  else if (event.type === 'land') rumble(Math.min(1, (event.impact || 0) / 10), 200);
  else if (event.type === 'smash') rumble(0.4, 100);
}
