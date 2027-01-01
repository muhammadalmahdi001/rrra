// Collects one race's stunt figures and sends them to the server when it finishes.
import { apiRequest } from '../config.js';

export class RunRecorder {
  constructor(trackId) {
    this.trackId = trackId;
    this.runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    this.counts = { nearMiss: 0, overtake: 0, smash: 0 };
    this.sent = false;
  }

  note(event) {
    if (event.type in this.counts) this.counts[event.type]++;
  }

  /** Returns newly earned awards; empty when offline or already sent. */
  async submit(tracker) {
    if (this.sent) return [];
    this.sent = true;
    try {
      const result = await apiRequest('/api/stunts', {
        method: 'POST',
        body: {
          runId: this.runId,
          trackId: this.trackId,
          score: Math.min(500000, tracker.score),
          nearMisses: this.counts.nearMiss,
          overtakes: this.counts.overtake,
          smashes: this.counts.smash,
          maxCombo: tracker.best.combo,
          airtime: Math.min(30, tracker.best.airtime),
        },
      });
      return result.newAwards || [];
    } catch {
      return [];
    }
  }
}
