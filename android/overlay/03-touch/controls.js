// Multi-touch driving controls. Replaces the game's per-button binding with one tracker that
// follows every finger, so a finger that slides off a button releases it (and may slide onto
// the next one). The game's Input object and its `touch` flags are unchanged.
import { Input } from '/src/input/Input.js';

const buttons = [];          // { el, control }
const fingers = new Map();   // pointerId -> button currently under that finger (or null)
let input = null;

Input.prototype.bindButton = function bindButton(el, control) {
  if (!el) return;
  input = this;
  buttons.push({ el, control });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
};

const gameReset = Input.prototype.reset;
Input.prototype.reset = function reset() {
  gameReset.call(this);
  fingers.clear();
  for (const b of buttons) b.el.classList.remove('active');
};

/** Button under (x, y). Targets are slightly larger than drawn; `current` is a bit sticky. */
function hit(x, y, current) {
  let best = null;
  let bestScore = Infinity;
  for (const b of buttons) {
    const r = b.el.getBoundingClientRect();
    if (!r.width) continue;
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) / (r.width / 2);
    const score = b === current ? d - 0.12 : d;
    if (score <= 1.12 && score < bestScore) { best = b; bestScore = score; }
  }
  return best;
}

function apply() {
  if (!input) return;
  const held = new Set();
  for (const b of fingers.values()) if (b) held.add(b.control);
  for (const b of buttons) b.el.classList.toggle('active', held.has(b.control));
  // Nitro needs throttle (VehiclePhysics), and one thumb cannot hold both, so NITRO and
  // DRIFT keep the gas on unless the brake is pressed.
  if ((held.has('nitro') || held.has('handbrake')) && !held.has('brake')) held.add('throttle');
  for (const key of Object.keys(input.touch)) input.touch[key] = held.has(key);
}

function down(e) {
  if (!document.body.classList.contains('racing')) return;
  // Never take touches away from dialogs or the pause / camera buttons.
  if (e.target.closest?.('.layer, button, select, input')) return;
  const b = hit(e.clientX, e.clientY, null);
  if (!b) return;
  e.preventDefault();
  fingers.set(e.pointerId, b);
  apply();
}

function move(e) {
  if (!fingers.has(e.pointerId)) return;
  const current = fingers.get(e.pointerId);
  const next = hit(e.clientX, e.clientY, current);
  if (next === current) return;
  fingers.set(e.pointerId, next);
  apply();
}

function up(e) {
  if (fingers.delete(e.pointerId)) apply();
}

addEventListener('pointerdown', down, { capture: true, passive: false });
addEventListener('pointermove', move, { capture: true });
addEventListener('pointerup', up, { capture: true });
addEventListener('pointercancel', up, { capture: true });
