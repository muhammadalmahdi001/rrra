// Loaded before main.js. Remove the script tag in index.html to get the old handling back.
import './handling.js';
import './effects.js';
import './quality.js';
import { RaceSimulation } from '../race/RaceSimulation.js';
import { StuntTracker } from './stunts.js';
import { StuntFeed } from '../ui/StuntFeed.js';
import { startPerfMeter } from '../ui/PerfMeter.js';

const emit = RaceSimulation.prototype.emit;
RaceSimulation.prototype.emit = function (type, data) {
  if (type === 'scrape' && data?.isPlayer) window.dispatchEvent(new CustomEvent('apex-scrape', { detail: data }));
  return emit.call(this, type, data);
};

// Stunt scoring for the player, fed from the same events main.js consumes.
const tracker = new StuntTracker();
let feed = null;
let scored = null;
const drainEvents = RaceSimulation.prototype.drainEvents;
RaceSimulation.prototype.drainEvents = function () {
  const events = drainEvents.call(this);
  if (scored !== this) {
    scored = this;
    tracker.reset();
    feed?.clear();
  }
  for (const event of events) {
    if (!(event.isPlayer || event.racerId === 'player')) continue;
    for (const popup of tracker.handle(event)) {
      feed ||= new StuntFeed();
      feed.show(popup, tracker.score);
    }
  }
  return events;
};

if (new URLSearchParams(location.search).has('perf')) {
  startPerfMeter(() => window.__game?.store?.settings?.quality || 'current');
}
