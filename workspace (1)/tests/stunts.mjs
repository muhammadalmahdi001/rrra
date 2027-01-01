import assert from 'node:assert/strict';
import { StuntTracker } from '../public/src/feel/stunts.js';
import { Awareness } from '../public/src/feel/awareness.js';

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

const car = (x, z) => ({ x, z, yaw: 0, speed: 50, halfWidth: 1, halfLength: 2.3 });
const player = { car: car(0, 0), position: 3 };
const rival = { car: car(2.8, 1) };
const aware = new Awareness();
aware.update(0.1, player, [player, rival]);
rival.car.z = -1;
assert.equal(aware.update(0.1, player, [player, rival]).events[0].type, 'nearMiss');
player.position = 2;
let events = [];
for (let i = 0; i < 12; i++) events.push(...aware.update(0.1, player, [player]).events);
assert.deepEqual(events.map((e) => e.type), ['overtake']);
console.log('stunts OK');
