// Developer 5: Android back button and audio lifecycle. Runs before /src/main.js.
import { AudioEngine } from '/src/audio/AudioEngine.js';
import { h, openLayer } from '/src/ui/dom.js';

const App = window.Capacitor?.Plugins?.App;
const away = new Set(); // why the game is in the background; empty means in front
let audio = null;

const race = () => window.__game?.race;

// The same path a keyboard player uses, so the game's own pause menu opens.
function pressPause() {
  for (const type of ['keydown', 'keyup']) {
    window.dispatchEvent(new KeyboardEvent(type, { code: 'Escape' }));
  }
}

const unlock = AudioEngine.prototype.unlock;
AudioEngine.prototype.unlock = async function () {
  audio = this;
  await unlock.call(this);
  if (away.size) await this.ctx?.suspend();
};

function leave(reason) {
  away.add(reason);
  const current = race();
  if (current && !current.paused && !current.done) pressPause();
  audio?.ctx?.suspend().catch(() => {});
}

function comeBack(reason) {
  away.delete(reason);
  if (!away.size) audio?.ctx?.resume().catch(() => {});
}

document.addEventListener('visibilitychange', () => (document.hidden ? leave : comeBack)('hidden'));
window.addEventListener('blur', () => leave('blur'));
window.addEventListener('focus', () => comeBack('blur'));
App?.addListener('pause', () => leave('app'));
App?.addListener('resume', () => comeBack('app'));

// A touch proves the app is in front. A finger lifting also counts as a user gesture
// (pointerdown from a finger does not), so sound that failed to start gets another try.
function wake() {
  away.clear();
  if (audio?.ctx?.state === 'suspended') audio.unlock();
}
for (const type of ['pointerup', 'touchend']) window.addEventListener(type, wake, true);

const buttonIn = (root, label) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent === label);

function askToQuit() {
  const layer = openLayer(
    h(
      'div',
      { class: 'card' },
      h('h3', { text: 'Quit Apex Velocity?' }),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn danger', text: 'Quit', onclick: () => App.exitApp() }),
        h('button', { class: 'btn primary', text: 'Stay', onclick: () => layer.close() }),
      ),
    ),
  );
}

function back() {
  const dialog = [...document.querySelectorAll('#overlays .layer.show')].pop();
  if (dialog) {
    const resume = buttonIn(dialog, 'Resume');
    if (resume) resume.click();
    else dialog.querySelector('.layer-backdrop').click();
    return;
  }
  const current = race();
  if (current) {
    if (!current.done) pressPause();
    return;
  }
  const page = document.querySelector('#ui .pg');
  const label = { setup: 'Back', career: 'Back', garage: 'Back', results: 'Main menu' };
  const button = page && buttonIn(page, label[page.dataset.screen]);
  if (button) button.click();
  else askToQuit();
}

App?.addListener('backButton', back);
