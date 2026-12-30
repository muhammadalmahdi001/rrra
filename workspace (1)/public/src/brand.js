// SKIDDDR branding. Loaded before main.js; applies the name and logo without changing game logic.
import * as THREE from 'three';
import { GAME } from '../../shared/catalog.js';
import * as catalog from '../../shared/catalog.js';
import { Showroom } from './engine/Showroom.js';
import { LETTERS, FLAG, R, STRIPES, RED } from '../brand/paths.js';

const OLD_NAME = GAME.title;
GAME.title = 'SKIDDDR';
for (const group of Object.values(catalog)) {
  for (const item of Object.values(group || {})) {
    if (item?.desc?.includes('Apex Legend')) item.desc = item.desc.replace('an Apex Legend', 'a SKIDDDR Legend').replace('Apex Legend', 'SKIDDDR Legend');
  }
}

// The black edge is part of the artwork and keeps it readable on bright backgrounds.
const svg = (viewBox, body) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`)}`;
const shape = (d, fill) => `<path fill="${fill}" fill-rule="evenodd" d="${d}"/>`;
const all = LETTERS + FLAG + R + STRIPES;
const WORDMARK = svg('-20 -20 1530 360',
  `<path d="${all}" fill="none" stroke="#000" stroke-width="30" stroke-linejoin="round"/>`
  + shape(LETTERS, '#fff') + shape(FLAG, '#fff') + shape(R, RED) + shape(STRIPES, RED));
const ICON = svg('977 -146 560 560',
  `<rect x="977" y="-146" width="560" height="560" rx="112" fill="#0a0a0c"/>${shape(FLAG, '#fff')}${shape(R, RED)}`);

for (const rel of ['icon', 'apple-touch-icon']) {
  document.querySelector(`link[rel="${rel}"]`)?.remove();
  const link = Object.assign(document.createElement('link'), { rel, href: ICON });
  document.head.append(link);
}
document.title = GAME.title;

// ---- Signs inside the 3D world are painted with fillText, so draw the wordmark there instead.
const SLOGANS = { 'VELOCITY ENERGY': 'RACING ENERGY', 'FEEL THE VELOCITY': 'FEEL THE SKID' };
const context = CanvasRenderingContext2D.prototype;
const fillText = context.fillText;
context.fillText = function (text, x, y, maxWidth) {
  if (text !== 'APEX' && text !== OLD_NAME) {
    const words = SLOGANS[text] || text;
    return maxWidth === undefined ? fillText.call(this, words, x, y) : fillText.call(this, words, x, y, maxWidth);
  }
  const px = Number(/(\d+)px/.exec(this.font)?.[1] || 40);
  const width = Math.min(px * 1.3 * (1490 / 320), maxWidth ?? this.canvas.width - 24);
  const scale = width / 1490;
  const left = this.textAlign === 'center' ? x - width / 2 : x;
  this.save();
  this.translate(left, y - (320 * scale) / 2);
  this.scale(scale, scale);
  this.lineJoin = 'round';
  this.lineWidth = 30;
  this.strokeStyle = '#000';
  this.stroke(new Path2D(all));
  for (const [d, fill] of [[LETTERS + FLAG, '#fff'], [R + STRIPES, RED]]) {
    this.fillStyle = fill;
    this.fill(new Path2D(d), 'evenodd');
  }
  this.restore();
};

// ---- Garage lighting in the logo's red and white instead of cyan and orange.
const RECOLOUR = { '00e5ff': RED, 'ff7a18': '#ffffff', '3a86ff': RED };
const update = Showroom.prototype.update;
Showroom.prototype.update = function (dt) {
  if (!this.branded) {
    this.branded = true;
    this.scene.traverse((node) => {
      const material = node.material;
      if (!material?.isMeshBasicMaterial || material.map) return;
      const { r, g, b } = material.color;
      const peak = Math.max(r, g, b, 1);
      const hex = new THREE.Color(r / peak, g / peak, b / peak).getHexString();
      if (RECOLOUR[hex]) material.color.set(RECOLOUR[hex]).multiplyScalar(peak);
    });
  }
  update.call(this, dt);
  this.rimRing.material.color.set(RED).multiplyScalar(1.6 + Math.sin(this.time * 2.2) * 0.2);
};

// ---- Menus: put the wordmark where the name appears.
const logo = (className) => Object.assign(document.createElement('img'), { src: WORDMARK, alt: '', className });
function decorate(node) {
  const heading = node.querySelector?.('.pg h2, :scope > .row > h2');
  if (heading?.textContent === GAME.title) {
    heading.classList.add('sk-title');
    heading.append(logo('sk-hero'));
  } else if (/^(Finished|Time up|Eliminated)/.test(heading?.textContent || '')) {
    heading.after(logo('sk-small'));
  }
  const paused = [...(node.querySelectorAll?.('h3') || [])].find((h) => h.textContent === 'Paused');
  paused?.before(logo('sk-pause'));
  // The Android quit dialog names the game.
  for (const h3 of node.querySelectorAll?.('h3') || []) h3.textContent = h3.textContent.replace('Apex Velocity', GAME.title);
  const card = node.querySelector?.('.card');
  if (card?.textContent === 'Loading…') card.prepend(logo('sk-hero'));
}
const observer = new MutationObserver((records) => {
  for (const r of records) for (const node of r.addedNodes) if (node.isConnected) decorate(node);
});
for (const id of ['ui', 'overlays']) observer.observe(document.getElementById(id), { childList: true });

// ---- Turn the remaining blues in every stylesheet into the logo's red, or neutral dark.
function recolour(match, r, g, b, a = 1) {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const light = (max + min) / 2;
  if (!(b > r && max - min > 0.08)) return match;
  if (light < 0.3 || light > 0.72) {
    const grey = Math.round(light * 255);
    return `rgba(${grey}, ${grey}, ${Math.min(255, grey + 3)}, ${a})`;
  }
  return `rgba(238, ${light > 0.55 ? 70 : 22}, ${light > 0.55 ? 78 : 32}, ${a})`;
}
const RGB = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/g;
const HEX = /#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/gi;
function repaint(rules) {
  for (const rule of rules) {
    if (rule.cssRules?.length) repaint(rule.cssRules);
    if (!rule.style) continue;
    const before = rule.style.cssText;
    const after = before
      .replace(HEX, (m, r, g, b) => recolour(m, parseInt(r, 16), parseInt(g, 16), parseInt(b, 16)))
      .replace(RGB, (m, r, g, b, a) => recolour(m, +r, +g, +b, a));
    if (after !== before) rule.style.cssText = after;
  }
}
const repaintAll = () => { for (const sheet of document.styleSheets) repaint(sheet.cssRules); };
if (document.readyState === 'complete') repaintAll();
else addEventListener('load', repaintAll);

// The speedometer arc is an SVG gradient, outside the stylesheets.
new MutationObserver(() => {
  for (const stop of document.querySelectorAll('#hud stop[stop-color="#00e5ff"], #hud stop[stop-color="#3a86ff"]')) {
    stop.setAttribute('stop-color', stop.getAttribute('stop-color') === '#00e5ff' ? '#ffffff' : RED);
  }
}).observe(document.getElementById('hud'), { childList: true, subtree: true });
