import test from 'node:test';
import assert from 'node:assert/strict';
import { TiltSource } from '../src/tilt.js';

function harness(t) {
  const listeners = {};
  const original = globalThis.window;
  globalThis.window = {
    DeviceOrientationEvent: class {},
    DeviceMotionEvent: class {},
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    removeEventListener: (type, fn) => {
      listeners[type] = (listeners[type] || []).filter((handler) => handler !== fn);
    },
  };
  t.after(() => {
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
  });
  return listeners;
}

async function enabledTilt(t) {
  const listeners = harness(t);
  const events = [];
  const tilt = new TiltSource({ onEvent: (event) => events.push(event) });
  tilt.minInterval = 0;
  await tilt.enable();
  return { listeners, events, tilt };
}

function feed(listeners, gamma) {
  for (const handler of listeners.deviceorientation || []) handler({ beta: 0, gamma });
}

test('tilt permission adds both sensor listeners and disable removes them', async (t) => {
  const { listeners, tilt } = await enabledTilt(t);
  assert.equal(listeners.deviceorientation.length, 1);
  assert.equal(listeners.devicemotion.length, 1);
  assert.equal(tilt.shakeAvailable, true);
  tilt.disable();
  assert.equal(listeners.deviceorientation.length, 0);
  assert.equal(listeners.devicemotion.length, 0);
});

test('threshold crossings emit one event per direction until recentred', async (t) => {
  const { listeners, events, tilt } = await enabledTilt(t);
  tilt.setThresholds({ enabled: true, degrees: 10 });
  feed(listeners, 0); // calibrate baseline
  for (let i = 0; i < 40; i += 1) feed(listeners, 25);
  for (let i = 0; i < 40; i += 1) feed(listeners, 0);
  for (let i = 0; i < 40; i += 1) feed(listeners, -25);

  assert.deepEqual(events.filter((e) => e.type === 'threshold').map((e) => e.direction), [1, -1]);
});

test('disabled thresholds emit no events', async (t) => {
  const { listeners, events } = await enabledTilt(t);
  feed(listeners, 0);
  for (let i = 0; i < 40; i += 1) feed(listeners, 40);
  assert.equal(events.length, 0);
});

test('shake events respect the threshold and cooldown', async (t) => {
  const { listeners, events, tilt } = await enabledTilt(t);
  tilt.setShake({ enabled: true, threshold: 2 });
  const motion = listeners.devicemotion[0];
  motion({ acceleration: { x: 0.5, y: 0, z: 0 } });
  motion({ acceleration: { x: 3, y: 0, z: 0 } });
  motion({ acceleration: { x: 3, y: 0, z: 0 } });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'shake');
});
