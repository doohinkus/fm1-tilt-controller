import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRAIN_PARAMS, applyCurve, clamp7, gestureById, isValidLearnCC, mapGesture,
  orient, smooth, tiltNorm, tiltToBend, tiltToCC, trackById,
} from '../src/cc-map.js';

test('clamp7 clamps and rounds 7-bit values', () => {
  assert.equal(clamp7(-5), 0);
  assert.equal(clamp7(200), 127);
  assert.equal(clamp7(63.6), 64);
  assert.equal(clamp7('nonsense'), 0);
});

test('SLOOP track 4 uses MIDI channel 10', () => {
  assert.equal(trackById(1).channel, 1);
  assert.equal(trackById(3).channel, 3);
  assert.equal(trackById(4).channel, 10);
  assert.equal(trackById(99).channel, 1);
});

test('MIDI LEARN rejects reserved and out-of-range CCs', () => {
  assert.equal(isValidLearnCC(20), true);
  for (const cc of [0, 1, 6, 11, 32, 38, 64, 96, 101, 120, 127]) {
    assert.equal(isValidLearnCC(cc), false, `CC ${cc} must be reserved`);
  }
  assert.equal(isValidLearnCC(-1), false);
  assert.equal(isValidLearnCC(128), false);
  for (const param of GRAIN_PARAMS) assert.equal(isValidLearnCC(param.cc), true);
});

test('tiltToCC returns neutral inside the dead zone', () => {
  assert.equal(tiltToCC(0, { neutral: 64 }), 64);
  assert.equal(tiltToCC(2, { neutral: 64, deadZone: 3 }), 64);
  assert.equal(tiltToCC(-2, { neutral: 127, deadZone: 3 }), 127);
  assert.equal(tiltNorm(0), null);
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

test('curves reshape the sweep while keeping its ends', () => {
  assert.equal(applyCurve(0.5, 'linear'), 0.5);
  assert.equal(applyCurve(0.5, 'exp'), 0.25);
  assert.equal(applyCurve(0.25, 'log'), 0.5);
  assert.equal(applyCurve(0.5, 'smooth'), 0.5);
  const opts = { neutral: 64, range: 45, curve: 'exp' };
  assert.equal(tiltToCC(0, opts), 64);
  assert.equal(tiltToCC(-45, opts), 0);
  assert.equal(tiltToCC(45, opts), 127);
  assert.ok(tiltToCC(20, { ...opts, curve: 'exp' }) < tiltToCC(20, { ...opts, curve: 'linear' }));
});

test('stepped targets quantize to enum values', () => {
  const opts = { neutral: 0, min: 0, max: 11, steps: 12, range: 45 };
  assert.equal(tiltToCC(-45, opts), 0);
  assert.equal(tiltToCC(0, opts), 0);
  assert.equal(tiltToCC(45, opts), 11);
  const values = new Set();
  for (let d = -45; d <= 45; d += 1) values.add(tiltToCC(d, opts));
  assert.ok(values.size <= 12);
});

test('pitch bend is centred at 8192 and reaches both extremes', () => {
  const opts = { range: 45 };
  assert.equal(tiltToBend(0, opts), 8192);
  assert.equal(tiltToBend(-45, opts), 0);
  assert.equal(tiltToBend(45, opts), 16383);
});

test('a macro gesture maps one delta to several CCs', () => {
  const gesture = gestureById('texture-sweep');
  const mapped = mapGesture(gesture, 45, {
    range: 20,
    ccForParam: (id) => GRAIN_PARAMS.find((p) => p.id === id).cc,
  });
  assert.deepEqual(mapped.cc.map((t) => t.controller), [23, 22, 21, 25]);
  assert.deepEqual(mapped.cc.map((t) => t.label), ['DENS', 'SIZE', 'POS', 'SPRD']);
  assert.equal(mapped.cc[0].value, 127);
  assert.equal(mapped.bend, null);
});

test('the bend gesture emits no CCs', () => {
  const mapped = mapGesture(gestureById('bend'), 45, { range: 20 });
  assert.deepEqual(mapped.cc, []);
  assert.equal(mapped.bend, 16383);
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
