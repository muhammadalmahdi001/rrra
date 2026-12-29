// APEX VELOCITY — Unified input: keyboard, gamepad and on-screen (mouse/touch) controls.

export class Input {
  constructor() {
    this.enabled = false;
    this.keys = new Set();
    this.touch = { throttle: false, brake: false, left: false, right: false, handbrake: false, nitro: false };
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false;
    this.nitro = false;
    this.gamepadActive = false;
    this.lastSource = 'keyboard';
    this.listeners = new Map();
    this._gpPrev = {};
    this._bound = false;
    this._onKeyDown = (e) => this._keyDown(e);
    this._onKeyUp = (e) => this._keyUp(e);
    this._onBlur = () => this.reset();
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }
  emit(event, data) { for (const fn of this.listeners.get(event) || []) { try { fn(data); } catch (e) { console.error(e); } } }

  attach() {
    if (this._bound) return;
    this._bound = true;
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  detach() {
    if (!this._bound) return;
    this._bound = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }

  setEnabled(v) {
    const was = this.enabled;
    this.enabled = !!v;
    if (!this.enabled) this.reset();
    if (this.enabled && !was) { this.steer = 0; this.throttle = 0; this.brake = 0; }
  }

  reset() {
    this.keys.clear();
    this.touch = { throttle: false, brake: false, left: false, right: false, handbrake: false, nitro: false };
    this.steer = 0; this.throttle = 0; this.brake = 0; this.handbrake = false; this.nitro = false;
  }

  _keyDown(e) {
    const code = e.code;
    const racingKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'];
    if (racingKeys.includes(code) && this.enabled) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(code);
    if (code === 'Escape' || code === 'KeyP') { this.emit('pause'); return; }
    if (!this.enabled) return;
    if (code === 'KeyC') this.emit('camera');
    if (code === 'KeyM') this.emit('mute');
  }

  _keyUp(e) {
    this.keys.delete(e.code);
  }

  /** Pointer binding for on-screen driving buttons (works with mouse and touch). */
  bindButton(el, control) {
    if (!el) return;
    const down = (e) => {
      e.preventDefault();
      if (el.setPointerCapture && e.pointerId != null) { try { el.setPointerCapture(e.pointerId); } catch { /* noop */ } }
      this.touch[control] = true; el.classList.add('active');
    };
    const up = (e) => {
      if (e) e.preventDefault();
      this.touch[control] = false; el.classList.remove('active');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _pollGamepad(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) { if (p && p.connected && p.axes && p.axes.length >= 2) { gp = p; break; } }
    this.gamepadActive = false;
    if (!gp) { this._gpAxes = null; return null; }
    const ax = gp.axes[0] || 0;
    const dead = 0.12;
    const steerAxis = Math.abs(ax) > dead ? Math.sign(ax) * (Math.abs(ax) - dead) / (1 - dead) : 0;
    const b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4));
    const val = (i) => (gp.buttons[i] ? (gp.buttons[i].value ?? (gp.buttons[i].pressed ? 1 : 0)) : 0);
    const throttle = Math.min(1, val(7)) || (b(0) ? 1 : 0);
    const brake = Math.min(1, val(6)) || (b(2) ? 1 : 0);
    // edge-triggered actions
    const edges = { camera: b(3), pause: b(9) };
    for (const k of Object.keys(edges)) {
      if (edges[k] && !this._gpPrev[k]) {
        if (k === 'pause') this.emit('pause'); else if (this.enabled) this.emit(k);
      }
      this._gpPrev[k] = edges[k];
    }
    if (Math.abs(steerAxis) > 0.01 || throttle > 0.05 || brake > 0.05 || b(1) || b(2)) this.gamepadActive = true;
    return { steerAxis, throttle, brake, handbrake: b(2) && !(val(6) > 0.1) ? false : b(2), nitro: b(1) };
  }

  /** Advance and return the driving control state. */
  update(dt) {
    const k = this.keys;
    const out = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    if (!this.enabled) {
      this.steer = 0; this.throttle = 0; this.brake = 0; this.handbrake = false; this.nitro = false;
      return out;
    }
    let up = k.has('KeyW') || k.has('ArrowUp') || this.touch.throttle;
    let down = k.has('KeyS') || k.has('ArrowDown') || this.touch.brake;
    let left = k.has('KeyA') || k.has('ArrowLeft') || this.touch.left;
    let right = k.has('KeyD') || k.has('ArrowRight') || this.touch.right;
    let hand = k.has('Space') || this.touch.handbrake;
    let nitro = k.has('ShiftLeft') || k.has('ShiftRight') || this.touch.nitro;
    let steerTarget = (right ? 1 : 0) - (left ? 1 : 0);
    let thrTarget = up ? 1 : 0;
    let brkTarget = down ? 1 : 0;

    const gp = this._pollGamepad(dt);
    if (gp) {
      if (Math.abs(gp.steerAxis) > 0.02) { steerTarget = gp.steerAxis; this.lastSource = 'gamepad'; }
      if (gp.throttle > thrTarget) thrTarget = gp.throttle;
      if (gp.brake > brkTarget) brkTarget = gp.brake;
      if (gp.nitro) nitro = true;
      if (gp.handbrake) hand = true;
    }

    // Steering smoothing: quick to turn in, slightly quicker to self-centre
    const rate = Math.abs(steerTarget) > Math.abs(this.steer) && Math.sign(steerTarget) === Math.sign(this.steer || steerTarget) ? 5.2 : (steerTarget === 0 ? 7.5 : 6.4);
    const diff = steerTarget - this.steer;
    const step = rate * dt;
    if (Math.abs(diff) <= step) this.steer = steerTarget;
    else this.steer += Math.sign(diff) * step;
    // non-linear steering response for keyboard (finer at small angles)
    const shaped = Math.sign(this.steer) * Math.pow(Math.abs(this.steer), 1.25);

    // Pedal smoothing (fast attack, faster release for brake)
    this.throttle += (thrTarget - this.throttle) * Math.min(1, dt * 14);
    if (this.throttle < 0.01) this.throttle = 0;
    this.brake += (brkTarget - this.brake) * Math.min(1, dt * (brkTarget > this.brake ? 18 : 22));
    if (this.brake < 0.01) this.brake = 0;
    this.handbrake = hand;
    this.nitro = nitro;

    out.throttle = this.throttle;
    out.brake = this.brake;
    out.steer = shaped;
    out.handbrake = hand;
    out.nitro = nitro;
    return out;
  }
}
