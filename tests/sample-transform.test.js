import test from 'node:test';
import assert from 'node:assert/strict';
import { reversePcm, speedPcm, transformPcm } from '../src/fm1/sample-transform.js';

test('reversePcm reverses a buffer without mutating the original', () => {
  const input = Int16Array.from([1, 2, 3]);
  assert.deepEqual(Array.from(reversePcm(input)), [3, 2, 1]);
  assert.deepEqual(Array.from(input), [1, 2, 3]);
});

test('reversing twice returns the original', () => {
  const input = Int16Array.from([1, 2, 3, 4, 5]);
  assert.deepEqual(Array.from(reversePcm(reversePcm(input))), Array.from(input));
});

test('reversePcm handles empty and single-sample buffers', () => {
  assert.equal(reversePcm(new Int16Array(0)).length, 0);
  assert.deepEqual(Array.from(reversePcm(Int16Array.from([7]))), [7]);
});

test('speedPcm halves the length at 2x and doubles it at 0.5x', () => {
  const input = Int16Array.from({ length: 8 }, (_, i) => i * 100);
  assert.equal(speedPcm(input, 2).length, 4);
  assert.equal(speedPcm(input, 0.5).length, 16);
  assert.equal(speedPcm(input, 1).length, 8);
});

test('speedPcm keeps a rising ramp rising and stays in Int16 range', () => {
  const input = Int16Array.from({ length: 8 }, (_, i) => i * 100);
  const slow = speedPcm(input, 0.5);
  assert.ok(slow.every((value) => Number.isInteger(value)));
  for (let i = 1; i < slow.length; i += 1) assert.ok(slow[i] >= slow[i - 1]);

  const extremes = Int16Array.from([-32768, 0, 32767]);
  const stretched = speedPcm(extremes, 0.5);
  assert.ok(stretched.every((value) => value >= -32768 && value <= 32767));
  assert.ok(stretched.every((value) => Number.isFinite(value)));
});

test('speedPcm holds the last sample at the end of a slowdown', () => {
  const input = Int16Array.from([10, 20, 30]);
  const slow = speedPcm(input, 0.5);
  assert.equal(slow[slow.length - 1], 30);
});

test('speedPcm handles empty and single-sample buffers', () => {
  assert.equal(speedPcm(new Int16Array(0), 2).length, 0);
  assert.deepEqual(Array.from(speedPcm(Int16Array.from([7]), 2)), [7]);
});

test('transformPcm applies reverse before speed', () => {
  const input = Int16Array.from([1, 2, 3, 4]);
  const result = transformPcm(input, { reverse: true, speed: 2 });
  assert.deepEqual(Array.from(result.pcm), [4, 2]);
  assert.equal(result.frames, 2);
  assert.equal(result.duration, 2 / 32000);
});

test('transformPcm defaults to an unchanged copy at speed 1', () => {
  const input = Int16Array.from([5, 6, 7]);
  const result = transformPcm(input);
  assert.deepEqual(Array.from(result.pcm), [5, 6, 7]);
  assert.equal(result.duration, 3 / 32000);
});

test('invalid speeds throw with a clear message', () => {
  const pcm = Int16Array.from([1, 2, 3]);
  for (const factor of [0, -1, NaN, Infinity, 10, '', null]) {
    assert.throws(() => speedPcm(pcm, factor), /Speed must be a number between 0\.25 and 4/);
  }
});
