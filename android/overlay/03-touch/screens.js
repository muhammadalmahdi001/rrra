// Adapts the game's menu pages for a landscape phone. It only tags and rearranges the
// elements main.js creates, so the game's own click handlers keep working.
import { Showroom } from '/src/engine/Showroom.js';
import { GAME } from '/shared/catalog.js';

const ui = document.getElementById('ui');
const scroll = new Map();
let screen = '';

const NAMES = { [GAME.title]: 'menu', 'Race setup': 'setup', Career: 'career', Garage: 'garage' };

function decorate(pg) {
  const header = pg.firstElementChild;
  const title = header?.querySelector('h2')?.textContent;
  if (!title) return;
  const name = NAMES[title] || 'results';
  const same = name === screen;
  screen = name;
  pg.dataset.screen = name;
  document.body.dataset.avScreen = name;
  header.classList.add('av-header');

  const cards = [...pg.querySelectorAll(':scope > .card')];
  if (name === 'menu') {
    for (const card of cards) {
      // Keyboard help is useless on a phone. The car credit card must stay (CC BY licence).
      if (card.querySelector('h3')?.textContent === 'Controls') card.remove();
      else if (card.querySelector('small')) card.classList.add('av-credit');
    }
    const nav = document.createElement('div');
    nav.className = 'av-nav';
    const items = [...pg.querySelectorAll(':scope > .btn')];
    items[0]?.before(nav);
    nav.append(...items);
  }
  if (name === 'results') {
    const bar = document.createElement('div');
    bar.className = 'av-actions';
    bar.append(...pg.querySelectorAll(':scope > .btn'));
    pg.append(bar);
  } else {
    const back = [...pg.querySelectorAll(':scope > .btn.ghost')].find((b) => b.textContent === 'Back');
    if (back) header.prepend(back);
  }
  if (name === 'garage') {
    pg.querySelector(':scope > div:not([class])')?.classList.add('av-spacer');
    const strip = cards[0]?.querySelector('.row');
    const chosen = strip?.querySelector('.btn.primary');
    if (strip && chosen) {
      strip.classList.add('av-strip');
      strip.scrollLeft += chosen.getBoundingClientRect().left - strip.getBoundingClientRect().left
        - (strip.clientWidth - chosen.offsetWidth) / 2;
    }
  }
  // Buying or painting rebuilds the page; stay where the player was.
  ui.scrollTop = same ? (scroll.get(name) || 0) : 0;
}

ui.addEventListener('scroll', () => { if (screen) scroll.set(screen, ui.scrollTop); }, { passive: true });
new MutationObserver((records) => {
  for (const r of records) {
    for (const node of r.addedNodes) if (node.classList?.contains('pg') && node.isConnected) decorate(node);
  }
}).observe(ui, { childList: true });

// Menu and garage panels sit on the right, so shift the 3D car into the free space on the left.
const gameRender = Showroom.prototype.render;
Showroom.prototype.render = function render() {
  const pg = ui.firstElementChild;
  const side = pg && (pg.dataset.screen === 'menu' || pg.dataset.screen === 'garage');
  const shift = side ? Math.round(pg.offsetWidth / 2) : 0;
  const key = `${shift}:${innerWidth}:${innerHeight}`;
  if (this.avView !== key) {
    this.avView = key;
    if (shift) this.camera.setViewOffset(innerWidth, innerHeight, shift, 0, innerWidth, innerHeight);
    else this.camera.clearViewOffset();
  }
  return gameRender.call(this);
};
