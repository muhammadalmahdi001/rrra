// Loaded before main.js. Remove the script tag in index.html to get the old handling back.
import './handling.js';
import './effects.js';
import { RaceSimulation } from '../race/RaceSimulation.js';

const emit = RaceSimulation.prototype.emit;
RaceSimulation.prototype.emit = function (type, data) {
  if (type === 'scrape' && data?.isPlayer) window.dispatchEvent(new CustomEvent('apex-scrape', { detail: data }));
  return emit.call(this, type, data);
};
