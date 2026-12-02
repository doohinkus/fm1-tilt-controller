import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  decodePresetFile,
  encodePresetFile,
  isUserPreset,
  makeUserPreset,
  normalizePresets,
  readSavedPresets,
  writeSavedPresets,
} from '../src/strudel/user-presets.js';

function fakeStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('user presets round-trip through the JSON file format', () => {
  const original = [makeUserPreset('My beat', 'note("c e g").midi()')];
  const parsed = decodePresetFile(encodePresetFile(original));
  assert.deepEqual(parsed, original);
});

test('the file format is readable JSON with format and version', () => {
  const text = encodePresetFile([makeUserPreset('Test', 'note("c").midi()')]);
  const value = JSON.parse(text);
  assert.equal(value.format, 'fm1-strudel-presets');
  assert.equal(value.version, 1);
  assert.equal(value.presets[0].label, 'Test');
});

test('malformed files are rejected with a useful error', () => {
  assert.throws(() => decodePresetFile('not json'), /not valid JSON/);
  assert.throws(() => decodePresetFile('{"presets":"nope"}'), /presets/);
  assert.throws(() => decodePresetFile('{"presets":[]}'), /no usable presets/);
});

test('normalizePresets drops unusable entries and fills in labels', () => {
  const result = normalizePresets([
    { code: 'note("c").midi()' },
    { id: 'user-abc', label: 'Named', code: 'note("d").midi()' },
    { label: 'No code' },
  ]);
  assert.equal(result.length, 2);
  assert.equal(result[0].label, 'User 1');
  assert.ok(isUserPreset(result[0]));
  assert.equal(result[1].id, 'user-abc');
  assert.equal(result[1].label, 'Named');
});

test('saved presets read from and write to browser-style storage', () => {
  const storage = fakeStorage();
  assert.deepEqual(readSavedPresets(storage), []);

  const presets = [makeUserPreset('Saved', 'note("e").midi()')];
  writeSavedPresets(storage, presets);
  assert.ok(storage.getItem(STORAGE_KEY));
  assert.deepEqual(readSavedPresets(storage), presets);
});

test('makeUserPreset requires code and generates user-prefixed ids', () => {
  assert.throws(() => makeUserPreset('Empty', '  '), /empty/);
  const a = makeUserPreset('A', 'note("c").midi()');
  const b = makeUserPreset('B', 'note("d").midi()');
  assert.ok(isUserPreset(a));
  assert.notEqual(a.id, b.id);
});
