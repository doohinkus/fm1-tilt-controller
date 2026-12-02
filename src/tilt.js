import { orient, smooth } from './cc-map.js';

const AXIS_DEFAULTS = {
  x: { enabled: true, gesture: 'pan', range: 15, curve: 'exp', invert: false, deadZone: 3 },
  y: { enabled: true, gesture: 'texture-sweep', range: 15, curve: 'linear', invert: false, deadZone: 3 },
};

export class TiltSource {
  constructor({ onValue = () => {}, onEvent = () => {}, onState = () => {} } = {}) {
    this.onValue = onValue;
    this.onEvent = onEvent;
    this.onState = onState;
    this.enabled = false;
    this.baseline = null;
    this.last = null;
    this.smoothed = { x: 0, y: 0 };
    this.lastSentAt = 0;
    this.lastShakeAt = -Infinity;
    this.minInterval = 40; // ~25 Hz with 15ms BLE packets
    this.axes = structuredClone(AXIS_DEFAULTS);
    this.thresholds = { enabled: false, degrees: 30 };
    this.shake = { enabled: false, threshold: 1.6 };
    this.shakeAvailable = false;
    this.outside = { x: false, y: false };
    this.handler = this.handler.bind(this);
    this.motionHandler = this.motionHandler.bind(this);
  }

  static get permissionAvailable() {
    return typeof DeviceOrientationEvent !== 'undefined'
      && typeof DeviceOrientationEvent.requestPermission === 'function';
  }

  static get eventsAvailable() {
    return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  }

  static get motionAvailable() {
    return typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
  }

  static get motionPermissionAvailable() {
    return typeof DeviceMotionEvent !== 'undefined'
      && typeof DeviceMotionEvent.requestPermission === 'function';
  }

  async enable() {
    if (!TiltSource.eventsAvailable) throw new Error('Device orientation events are not available.');
    if (TiltSource.permissionAvailable) {
      // iOS: must be called from a real user gesture (the Enable Tilt tap).
      const result = await DeviceOrientationEvent.requestPermission();
      if (result !== 'granted') throw new Error('Motion permission was denied.');
    }
    window.addEventListener('deviceorientation', this.handler);

    let motion = false;
    if (TiltSource.motionAvailable) {
      try {
        motion = TiltSource.motionPermissionAvailable
          ? (await DeviceMotionEvent.requestPermission()) === 'granted'
          : true;
      } catch {
        motion = false;
      }
    }
    if (motion) window.addEventListener('devicemotion', this.motionHandler);
    this.shakeAvailable = motion;

    this.enabled = true;
    this.baseline = null;
    this.outside = { x: false, y: false };
    this.onState(motion ? 'enabled · shake available' : 'enabled · shake not available');
    return true;
  }

  disable() {
    if (!this.enabled) return;
    window.removeEventListener('deviceorientation', this.handler);
    window.removeEventListener('devicemotion', this.motionHandler);
    this.enabled = false;
    this.baseline = null;
    this.last = null;
    this.smoothed = { x: 0, y: 0 };
    this.shakeAvailable = false;
    this.onState('disabled');
  }

  calibrate() {
    this.baseline = this.last ? { ...this.last } : null;
    this.smoothed = { x: 0, y: 0 };
    this.outside = { x: false, y: false };
    this.onState(this.baseline ? 'calibrated' : 'waiting for orientation data');
    return Boolean(this.baseline);
  }

  setAxis(name, patch) {
    if (!this.axes[name]) return;
    this.axes[name] = { ...this.axes[name], ...patch };
  }

  setThresholds(patch) {
    this.thresholds = { ...this.thresholds, ...patch };
    this.outside = { x: false, y: false };
  }

  setShake(patch) {
    this.shake = { ...this.shake, ...patch };
    this.lastShakeAt = -Infinity;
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

    this.onValue({ dx: this.smoothed.x, dy: this.smoothed.y });
    this.checkThresholds(now);
  }

  checkThresholds(now) {
    if (!this.thresholds.enabled) return;
    const limit = this.thresholds.degrees;
    for (const axis of ['x', 'y']) {
      if (!this.axes[axis].enabled) continue;
      const value = this.smoothed[axis];
      const direction = value > limit ? 1 : value < -limit ? -1 : 0;
      if (direction && !this.outside[axis]) {
        this.outside[axis] = true;
        this.onEvent({ type: 'threshold', axis, direction, at: now });
      } else if (!direction && Math.abs(value) < limit * 0.6) {
        this.outside[axis] = false; // hysteresis: wait until back near centre
      }
    }
  }

  motionHandler(event) {
    if (!this.shake.enabled || !this.shakeAvailable) return;
    const accel = event.acceleration;
    if (!accel || accel.x == null || accel.y == null || accel.z == null) return;
    const magnitude = Math.hypot(accel.x || 0, accel.y || 0, accel.z || 0);
    const now = globalThis.performance?.now?.() ?? Date.now();
    if (magnitude < this.shake.threshold || now - this.lastShakeAt < 900) return;
    this.lastShakeAt = now;
    this.onEvent({ type: 'shake', magnitude, at: now });
  }
}
