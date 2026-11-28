import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp7, orient, smooth, tiltToCC, trackById } from '../src/cc-map.js';

test('clamp7 clamps and rounds 7-bit values', () => {
  assert.equal(clamp7(-5), 0);
  assert.equal(clamp7(200), 127);
  assert.equal(clamp7(63.6), 64);
  assert.equal(clamp7('nonsense'), 0);
});

test('FM1 Open V14 track 8 uses MIDI channel 10', () => {
  assert.equal(trackById(1).channel, 1);
  assert.equal(trackById(7).channel, 7);
  assert.equal(trackById(8).channel, 10);
  assert.equal(trackById(99).channel, 1);
});

test('tiltToCC returns neutral inside the dead zone', () => {
  assert.equal(tiltToCC(0, { neutral: 64 }), 64);
  assert.equal(tiltToCC(2, { neutral: 64, deadZone: 3 }), 64);
  assert.equal(tiltToCC(-2, { neutral: 127, deadZone: 3 }), 127);
});

test('tiltToCC sweeps the full 7-bit range for bipolar targets', () => {
  const opts = { neutral: 64, range: 45 };
  assert.equal(tiltToCC(-45, opts), 0);
  assert.equal(tiltToCC(45, opts), 127);
  assert.equal(tiltToCC(0, opts), 64);
});

test('tiltToCC clamps beyond range and honors invert', () => {
  const opts = { neutral: 64, range: 45 };
  assert.equal(tiltToCC(90, opts), 127);
  assert.equal(tiltToCC(-90, opts), 0);
  assert.equal(tiltToCC(-45, { ...opts, invert: true }), 127);
});

test('unipolar targets stay at minimum for negative tilt', () => {
  const opts = { neutral: 0, range: 45, unipolar: true };
  assert.equal(tiltToCC(-20, opts), 0);
  assert.equal(tiltToCC(0, opts), 0);
  assert.equal(tiltToCC(45, opts), 127);
});

test('smooth is a stable one-pole filter', () => {
  let value = 0;
  for (let i = 0; i < 60; i += 1) value = smooth(value, 100);
  assert.ok(value > 99 && value <= 100);
  assert.equal(smooth(50, 100, 1), 100);
});

test('orient swaps axes for landscape angles', () => {
  assert.deepEqual(orient(10, 20, 0), { x: 10, y: 20 });
  assert.deepEqual(orient(10, 20, 90), { x: 20, y: -10 });
  assert.deepEqual(orient(10, 20, 180), { x: -10, y: -20 });
});
