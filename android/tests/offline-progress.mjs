// Plays the packaged game (android/www) with the internet blocked:
// finish races, buy a car, reload, and check that the progress is still there.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const androidDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(androidDir, 'www');
const output = path.join(androidDir, 'build/test-results');
const CAR = { id: 'kestrel_r', name: 'Kestrel R' };
const MAX_RACES = 12;

assert.ok(fs.existsSync(path.join(www, 'index.html')), 'android/www is missing: run "npm run www" first');
fs.mkdirSync(output, { recursive: true });

const server = await serve(www);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const context = await browser.newContext({
  viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, serviceWorkers: 'block',
});

// Airplane mode: anything that is not the app itself is refused and reported.
const outside = [];
await context.route('**/*', (route) => {
  const url = route.request().url();
  if (url.startsWith(`${origin}/`) || /^(data|blob):/.test(url)) return route.continue();
  outside.push(url);
  return route.abort('internetdisconnected');
});
await context.routeWebSocket(/.*/, (socket) => { outside.push(socket.url()); socket.close(); });

const page = await context.newPage();
page.setDefaultTimeout(120_000);
const errors = [];
page.on('pageerror', (err) => errors.push(err.message));
page.on('console', (msg) => {
  if (msg.type() === 'error' || /Car model unavailable/.test(msg.text())) errors.push(msg.text());
});

const button = (name) => page.getByRole('button', { name, exact: true });
const heading = (name) => page.locator('#ui h2', { hasText: name });
const ready = () => page.waitForFunction(() => window.__game?.store.ready
  && document.querySelector('#ui h2')?.textContent && document.querySelector('#ui .btn'));
const progress = () => page.evaluate(() => {
  const { state } = window.__game.store;
  return {
    credits: state.player.credits,
    level: state.player.level,
    selected: state.selectedVehicleId,
    vehicles: state.vehicles.map((v) => v.vehicleId).sort(),
    career: state.career,
    tracks: [...state.unlockedTracks].sort(),
  };
});

// Hands the player's car to the game's own AI driver and runs the simulation to the flag.
// The result then goes through the game's normal finish and save code.
async function driveToFinish() {
  await page.waitForFunction(() => window.__game.race);
  await page.evaluate(async () => {
    const { AiDriver } = await import('/src/ai/AiDriver.js');
    const { buildSpeedProfile } = await import('/src/ai/RaceLine.js');
    const { surfaceGripFor } = await import('/src/physics/VehiclePhysics.js');
    const { race } = window.__game;
    const { sim } = race;
    const { player } = sim;
    const profile = buildSpeedProfile(sim.geom, sim.line, player.spec, surfaceGripFor(player.spec, sim.weather));
    const driver = new AiDriver({
      geom: sim.geom, line: sim.line, profile, spec: player.spec, personality: 'balanced',
      skill: 1, seed: 11, name: 'test', topSpeedMs: player.spec.topSpeed / 3.6,
    });
    driver.maxProfile = Math.max(1, ...profile);
    driver.rubber = 1;
    sim.start();
    const STEP = 1 / 120;
    for (let i = 0; i < 120 * 900 && !sim.playerDone; i++) {
      sim.setPlayerInput(driver.update(STEP, player, sim.racers, {
        started: true, finalLap: player.laps >= sim.laps - 1, speedScale: 1,
      }));
      sim.step(STEP);
    }
    sim.drainEvents();
    for (const r of sim.racers) r.car.events.length = 0;
    race.countdown = 0;
    if (!sim.playerDone) throw new Error('The race did not end within 15 minutes of game time');
  });
  await button('Main menu').waitFor();
}

try {
  await page.goto(origin);
  await ready();
  const start = await progress();
  assert.ok(!start.vehicles.includes(CAR.id), 'a fresh install must not own the car yet');
  await page.evaluate(() => window.__game.store.updateSettings({ quality: 'low' }));

  const price = await page.evaluate(async (id) => {
    const { VEHICLE_BY_ID } = await import('/shared/catalog.js');
    return VEHICLE_BY_ID[id].price;
  }, CAR.id);

  let races = 0;
  let now = start;
  while (now.credits < price || now.level < 2) {
    assert.ok(races < MAX_RACES, `still cannot afford the car after ${races} races`);
    await button('Career').click();
    await heading('Career').waitFor();
    await button('Start').first().click();
    await driveToFinish();
    const title = await page.locator('#ui h2').textContent();
    assert.match(title, /^Finished P\d+\/\d+$/, `race ${races + 1} was not finished: ${title}`);
    await button('Main menu').click();
    const after = await progress();
    assert.ok(after.credits > now.credits, 'finishing a race must pay out');
    now = after;
    races++;
    console.log(`Race ${races}: ${title}, credits ${now.credits}, level ${now.level}`);
  }

  await button('Garage').click();
  await heading('Garage').waitFor();
  await button(CAR.name).click();
  await page.getByRole('button', { name: /^Buy / }).click();
  await button('Select').click();
  await button('Selected').waitFor();
  const before = await progress();
  assert.ok(before.vehicles.includes(CAR.id), 'the car was not bought');
  assert.equal(before.selected, CAR.id);
  assert.ok(before.credits < now.credits, 'buying the car must cost credits');

  await page.reload();
  await ready();
  assert.deepEqual(await progress(), before, 'progress changed across a reload');
  await button('Garage').click();
  await heading('Garage').waitFor();
  await button('Selected').waitFor();

  assert.deepEqual(outside, [], 'the app tried to reach the internet');
  assert.deepEqual(errors, [], 'the page logged errors');
  console.log(`PASS: ${races} race(s), bought ${CAR.name}, progress kept after reload, no internet used.`);
} catch (err) {
  await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  console.error('Page errors:', errors, 'Outside requests:', outside);
  throw err;
} finally {
  await browser.close();
  server.close();
}
