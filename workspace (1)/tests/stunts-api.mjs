import assert from 'node:assert/strict';
import { createApp } from '../server.js';

const app = createApp({ dbPath: ':memory:' });
const server = app.listen(0);
const url = `http://127.0.0.1:${server.address().port}/api/stunts`;
const post = (body) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
try {
  const run = { runId: 'test-run-1', trackId: 'meridian', score: 900, nearMisses: 30, maxCombo: 5 };
  const first = await (await post(run)).json();
  assert.deepEqual(first.newAwards.map((a) => a.id), ['threader', 'chain']);
  assert.deepEqual((await (await post(run)).json()).newAwards, []);
  assert.equal((await post({ ...run, runId: 'test-run-2', score: -1 })).status, 400);
  assert.equal((await post({ ...run, trackId: 'nowhere' })).status, 400);
  const data = await (await fetch(url)).json();
  assert.equal(data.totals.runs, 1);
  assert.equal(data.boards.meridian[0].score, 900);
  console.log('stunts API OK');
} finally {
  server.close();
}
