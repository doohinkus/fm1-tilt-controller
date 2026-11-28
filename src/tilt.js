import { clamp7, orient, smooth, tiltToCC } from './cc-map.js';

const AXIS_DEFAULTS = {
  x: { enabled: true, invert: false, range: 45, deadZone: 3, target: 'pan', neutral: 64, unipolar: false },
  y: { enabled: true, invert: true, range: 45, deadZone: 3, target: 'expression', neutral: 127, unipolar: false },
};

export class TiltSource {
  constructor({ onValue = () => {}, onState = () => {} } = {}) {
    this.onValue = onValue;
    this.onState = onState;
    this.enabled = false;
    this.baseline = null;
    this.last = null;
    this.smoothed = { x: 0, y: 0 };
    this.lastSentAt = 0;
    this.minInterval = 40; // ~25 Hz with 15ms BLE packets
    this.axes = structuredClone(AXIS_DEFAULTS);
    this.handler = this.handler.bind(this);
  }

  static get permissionAvailable() {
    return typeof DeviceOrientationEvent !== 'undefined'
      && typeof DeviceOrientationEvent.requestPermission === 'function';
  }

  static get eventsAvailable() {
    return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  }

  async enable() {
    if (!TiltSource.eventsAvailable) throw new Error('Device orientation events are not available.');
    if (TiltSource.permissionAvailable) {
      // iOS: must be called from a real user gesture (the Enable Tilt tap).
      const result = await DeviceOrientationEvent.requestPermission();
      if (result !== 'granted') throw new Error('Motion permission was denied.');
    }
    window.addEventListener('deviceorientation', this.handler);
    this.enabled = true;
    this.baseline = null;
    this.onState('enabled');
    return true;
  }

  disable() {
    if (!this.enabled) return;
    window.removeEventListener('deviceorientation', this.handler);
    this.enabled = false;
    this.baseline = null;
    this.last = null;
    this.smoothed = { x: 0, y: 0 };
    this.onState('disabled');
  }

  calibrate() {
    this.baseline = this.last ? { ...this.last } : null;
    this.smoothed = { x: 0, y: 0 };
    this.onState(this.baseline ? 'calibrated' : 'waiting for orientation data');
    return Boolean(this.baseline);
  }

  setAxis(name, patch) {
    if (!this.axes[name]) return;
    this.axes[name] = { ...this.axes[name], ...patch };
    this.onState('settings changed');
  }

  handler(event) {
    if (event.beta == null || event.gamma == null) return;
    const angle = globalThis.screen?.orientation?.angle ?? window.orientation ?? 0;
    const current = orient(event.gamma, event.beta, angle);
    this.last = current;
    if (!this.baseline) this.calibrate();
    if (!this.baseline) return;

    const rawX = current.x - this.baseline.x;
    const rawY = current.y - this.baseline.y;
    this.smoothed.x = smooth(this.smoothed.x, rawX);
    this.smoothed.y = smooth(this.smoothed.y, rawY);

    const now = globalThis.performance?.now?.() ?? Date.now();
    if (now - this.lastSentAt < this.minInterval) return;
    this.lastSentAt = now;

    const values = {};
    for (const axis of ['x', 'y']) {
      const cfg = this.axes[axis];
      if (!cfg.enabled) continue;
      values[axis] = tiltToCC(this.smoothed[axis], cfg);
    }
    this.onValue({
      dx: this.smoothed.x,
      dy: this.smoothed.y,
      values,
      cc: Object.fromEntries(['x', 'y'].map((axis) => [axis, this.axes[axis].target])),
    });
  }
}

export const neutralFor = (axis) => clamp7(AXIS_DEFAULTS[axis].neutral);
