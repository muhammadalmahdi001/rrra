// Loaded before main.js. Remove the script tag in index.html to get the old handling back.
import './handling.js';
import './effects.js';
import './quality.js';
import { RaceSimulation } from '../race/RaceSimulation.js';
import { RenderPipeline } from '../engine/Renderer.js';
import { StuntTracker } from './stunts.js';
import { Awareness } from './awareness.js';
import { arcadePopups } from './arcade.js';
import { StuntFeed } from '../ui/StuntFeed.js';
import { Proximity } from '../ui/Proximity.js';
import { watchMenu } from '../ui/StuntBoard.js';
import { watchBoostHelp } from '../ui/BoostHelp.js';
import { startPerfMeter } from '../ui/PerfMeter.js';
import { rumbleFor } from '../input/haptics.js';
import { options, watchSettings } from '../state/options.js';
import { RunRecorder } from '../state/RunRecorder.js';

const emit = RaceSimulation.prototype.emit;
RaceSimulation.prototype.emit = function (type, data) {
  if (type === 'scrape' && data?.isPlayer) window.dispatchEvent(new CustomEvent('apex-scrape', { detail: data }));
  return emit.call(this, type, data);
};

const tracker = new StuntTracker();
const feed = new StuntFeed();
const proximity = new Proximity();
let awareness = new Awareness();
let recorder = null;
let current = null;

function follow(sim) {
  if (current === sim) return;
  current = sim;
  tracker.reset();
  awareness = new Awareness();
  recorder = new RunRecorder(sim.geom?.def?.id);
  feed.clear();
  proximity.hide();
}

const step = RaceSimulation.prototype.step;
RaceSimulation.prototype.step = function (dt) {
  step.call(this, dt);
  follow(this);
  if (!this.started || this.playerDone || this.freeDrive) return proximity.hide();
  const { events, warnings } = awareness.update(dt, this.player, this.racers);
  for (const { type, ...data } of events) this.emit(type, { ...data, isPlayer: true });
  if (options.proximity) proximity.update(warnings);
  else proximity.hide();
};

async function finishRun(sim) {
  const popup = (label) => options.popups && feed.show({ label, points: tracker.score, combo: 1 }, tracker.score);
  const key = `apex.stunts.${sim.geom?.def?.id || 'track'}`;
  try {
    if (tracker.score > Number(localStorage.getItem(key) || 0)) {
      localStorage.setItem(key, String(tracker.score));
      popup('NEW BEST SCORE');
    }
  } catch {
    /* storage blocked */
  }
  for (const award of await recorder.submit(tracker)) popup(`AWARD: ${award.name}`);
}

const drainEvents = RaceSimulation.prototype.drainEvents;
RaceSimulation.prototype.drainEvents = function () {
  const events = drainEvents.call(this);
  follow(this);
  for (const event of events) {
    if (!(event.isPlayer || event.racerId === 'player')) continue;
    rumbleFor(event);
    recorder.note(event);
    for (const popup of [...tracker.handle(event), ...arcadePopups(event, tracker)]) {
      if (options.popups) feed.show(popup, tracker.score);
    }
    if (event.type === 'finish') finishRun(this);
  }
  return events;
};

// The speed blur follows speedKph, so a still value turns it off.
const render = RenderPipeline.prototype.render;
RenderPipeline.prototype.render = function (scene, camera) {
  if (!options.speedBlur) this.speedKph = 0;
  return render.call(this, scene, camera);
};

watchSettings((name, on) => {
  if (name === 'popups' && !on) feed.clear();
});
watchMenu();
watchBoostHelp();

if (new URLSearchParams(location.search).has('perf')) {
  startPerfMeter(() => window.__game?.store?.settings?.quality || 'current');
}
