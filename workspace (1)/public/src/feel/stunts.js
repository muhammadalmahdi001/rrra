// Scores jumps, landings, stunts, passes and smashes. Pure logic: runs in the browser and in Node.
const STUNTS = {
  barrelRoll: { label: 'BARREL ROLL', points: 600, nitro: 0.25 },
  flatSpin: { label: 'FLAT SPIN', points: 450, nitro: 0.2 },
  flip: { label: 'FLIP', points: 700, nitro: 0.3 },
};
const DRIVING = {
  smash: { label: 'SMASH', points: 50 },
  nearMiss: { label: 'NEAR MISS', points: 150 },
  overtake: { label: 'OVERTAKE', points: 250 },
};
const COMBO_WINDOW = 3.5;
const MAX_COMBO = 5;
const HARD_LANDING = 9; // m/s of downward speed

export class StuntTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.score = 0;
    this.combo = 0;
    this.comboUntil = 0;
    this.jumpedAt = null;
    this.pending = [];
    this.best = { airtime: 0, combo: 0 };
  }

  award(label, points, time) {
    this.combo = time <= this.comboUntil ? Math.min(MAX_COMBO, this.combo + 1) : 1;
    this.comboUntil = time + COMBO_WINDOW;
    this.best.combo = Math.max(this.best.combo, this.combo);
    const total = Math.round(points * this.combo);
    this.score += total;
    return { label, points: total, combo: this.combo };
  }

  /** Takes one simulation event and returns the popups to show. */
  handle(event) {
    const time = event.time || 0;
    if (event.type === 'jump') {
      this.jumpedAt = time;
      this.pending = [];
      return [];
    }
    if (event.type === 'stunt') {
      // A stunt only counts once the car lands it. `kind`, because `type` names the event.
      if (STUNTS[event.kind]) this.pending.push(STUNTS[event.kind]);
      return [];
    }
    if (DRIVING[event.type]) return [this.award(DRIVING[event.type].label, DRIVING[event.type].points, time)];
    if (event.type === 'wallHit') {
      this.combo = 0;
      this.comboUntil = 0;
      return [];
    }
    if (event.type !== 'land' || this.jumpedAt === null) return [];

    const airtime = time - this.jumpedAt;
    this.jumpedAt = null;
    const stunts = this.pending;
    this.pending = [];
    if ((event.impact || 0) > HARD_LANDING) {
      this.combo = 0;
      this.comboUntil = 0;
      return [{ label: 'HARD LANDING', points: 0, combo: 0 }];
    }
    this.best.airtime = Math.max(this.best.airtime, airtime);
    const popups = stunts.map((s) => this.award(s.label, s.points, time));
    if (airtime >= 0.4) popups.push(this.award(`AIR ${airtime.toFixed(1)}s`, airtime * 200, time));
    return popups;
  }
}

/** Nitro earned by a stunt, as a fraction of the tank. Agent 2 applies it in the physics. */
export const stuntNitro = (kind) => STUNTS[kind]?.nitro ?? 0;
