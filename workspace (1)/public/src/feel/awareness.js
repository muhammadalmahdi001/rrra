// Watches the cars around the player. Pure logic: runs in the browser and in Node.
const NEAR_GAP = 1.4; // metres between bodies
const MIN_SPEED = 20; // m/s, player
const MIN_CLOSING = 4; // m/s
const WARN_BEHIND = 16;
const HOLD = 1; // seconds a new position must last before it counts

/** Where `other` is from `me`. `ahead` is metres forward, `side` is positive to screen-left. */
export function relative(me, other) {
  const dx = other.x - me.x;
  const dz = other.z - me.z;
  const sin = Math.sin(me.yaw);
  const cos = Math.cos(me.yaw);
  return { ahead: dx * sin + dz * cos, side: dx * cos - dz * sin };
}

export class Awareness {
  constructor() {
    this.seen = new Map();
    this.best = null;
    this.pending = null;
    this.pendingFor = 0;
  }

  /** Returns { events, warnings } for one simulation step. */
  update(dt, player, racers) {
    const me = player.car;
    const events = [];
    const warnings = { left: 0, right: 0, behind: 0 };

    for (const racer of racers) {
      if (racer === player || racer.eliminated || racer.finished) continue;
      const car = racer.car;
      const { ahead, side } = relative(me, car);
      if (Math.abs(ahead) > 40 || Math.abs(side) > 12) {
        this.seen.delete(racer);
        continue;
      }
      const gap = Math.abs(side) - ((me.halfWidth || 1) + (car.halfWidth || 1));
      const length = (me.halfLength || 2.3) + (car.halfLength || 2.3);
      const last = this.seen.get(racer);
      const state = { ahead, touched: (last?.touched || false) || (gap < 0 && Math.abs(ahead) < length) };
      if (ahead > length) state.touched = false;

      // A near miss is a fast, close pass that never made contact.
      if (last && last.ahead > 0 && ahead <= 0 && !state.touched && gap >= 0 && gap < NEAR_GAP) {
        const closing = (last.ahead - ahead) / dt;
        if (me.speed > MIN_SPEED && closing > MIN_CLOSING) events.push({ type: 'nearMiss' });
      }
      this.seen.set(racer, state);

      const closeness = (range, distance) => Math.max(0, Math.min(1, 1 - distance / range));
      if (Math.abs(ahead) < length && Math.abs(side) < 7) {
        const key = side > 0 ? 'left' : 'right';
        warnings[key] = Math.max(warnings[key], closeness(7, Math.abs(side)));
      } else if (ahead <= -length && ahead > -WARN_BEHIND && Math.abs(side) < 6) {
        warnings.behind = Math.max(warnings.behind, closeness(WARN_BEHIND, -ahead));
      }
    }

    this.trackPosition(dt, player.position, events);
    return { events, warnings };
  }

  // Only a new best position scores, so swapping places back and forth earns nothing.
  trackPosition(dt, position, events) {
    if (this.best === null) {
      this.best = position;
      return;
    }
    if (position >= this.best) {
      this.pending = null;
      return;
    }
    if (this.pending !== position) {
      this.pending = position;
      this.pendingFor = 0;
    }
    this.pendingFor += dt;
    if (this.pendingFor >= HOLD) {
      events.push({ type: 'overtake', position });
      this.best = position;
      this.pending = null;
    }
  }
}
