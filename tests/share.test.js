import test from 'node:test';
import assert from 'node:assert/strict';
import { codeFromInput, PRESETS } from '../src/strudel/presets.js';

test('raw Strudel code passes through unchanged', () => {
  const code = '$: note("c e g").midi()';
  assert.equal(codeFromInput(`  ${code}  `), code);
});

test('a long strudel.cc URL decodes to its code', () => {
  const code = '$: note("<c e g>").midi()';
  const url = `https://strudel.cc/${encodeURIComponent(code)}`;
  assert.equal(codeFromInput(url), code);
});

test('a short strudel.cc hash is rejected with a useful message', () => {
  assert.throws(
    () => codeFromInput('https://strudel.cc/G0b0aNbF6mM1'),
    /cannot be decoded/i,
  );
});

test('empty input is rejected', () => {
  assert.throws(() => codeFromInput('   '), /paste/i);
});

test('presets contain playable Strudel code', () => {
  assert.ok(PRESETS.length >= 3);
  for (const preset of PRESETS) {
    assert.match(
      preset.code,
      /\b(?:s|sound)\(|\.(?:midi|bank)\(/,
      `${preset.id} must have an output`,
    );
  }
  const effects = PRESETS.find((p) => p.id === 'pattern-effects');
  assert.match(effects.code, /casio/);
  assert.match(effects.code, /jazz/);
  assert.equal(effects.requiresSamples, 'github:tidalcycles/Dirt-Samples');
});

test('removed starter presets are no longer offered', () => {
  const ids = PRESETS.map((preset) => preset.id);
  for (const id of ['workshop', 'pulse', 'rain', 'drift', 'drums']) {
    assert.ok(!ids.includes(id), `${id} must stay removed`);
  }
  assert.equal(PRESETS[0].id, '808-four');
});

test('808 presets route Strudel drum names to the FM-1 808 kit', () => {
  const kits = PRESETS.filter((preset) => preset.id.startsWith('808-'));
  assert.equal(kits.length, 3);
  for (const preset of kits) {
    assert.match(preset.code, /\bs\(/);
    assert.match(preset.code, /\.bank\("FM1_808"\)/);
  }
});

test('sample presets play on the phone without FM-1 MIDI', () => {
  const samples = PRESETS.filter((preset) => preset.id.startsWith('samples-'));
  assert.equal(samples.length, 2);
  for (const preset of samples) {
    assert.match(preset.code, /\bs\(/);
    assert.doesNotMatch(preset.code, /\.midi\(/);
    assert.ok(preset.requiresSamples?.length, `${preset.id} must load its sample maps`);
  }
  assert.match(samples.find((p) => p.id === 'samples-banks').requiresSamples.join(' '), /dough-samples/);
});
