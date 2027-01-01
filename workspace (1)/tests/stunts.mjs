import assert from 'node:assert/strict';
import { StuntTracker } from '../public/src/feel/stunts.js';

const t = new StuntTracker();
t.handle({ type: 'jump', time: 1 });
t.handle({ type: 'stunt', kind: 'barrelRoll', time: 1.5 });
const popups = t.handle({ type: 'land', impact: 4, time: 2 });
assert.deepEqual(popups.map((p) => p.combo), [1, 2]);
assert.equal(t.score, 600 + 400);

t.handle({ type: 'jump', time: 3 });
assert.equal(t.handle({ type: 'land', impact: 20, time: 4 })[0].label, 'HARD LANDING');
assert.equal(t.handle({ type: 'smash', time: 4.1 })[0].points, 50);
assert.deepEqual(t.handle({ type: 'land', time: 5 }), []);
console.log('stunts OK');
